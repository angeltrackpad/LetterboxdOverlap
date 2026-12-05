// Watchlist Overlap — tiny server that reads public Letterboxd watchlists and watched films.
// No dependencies. Needs Node 18 or newer. Run: node server.js  then open http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const CACHE_MS = 30 * 60 * 1000;   // remember each list for 30 minutes
const PARALLEL = 3;                // pages fetched at once per list
const GAP_MS = 150;                // pause between requests from each worker
const MAX_PAGES = 250;
const cache = new Map();
const INDEX = path.join(__dirname, 'public', 'index.html');

const decode = s => s
  .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&');

function parsePage(html) {
  const films = [];
  const tags = html.match(/<(?:div|li)\b[^>]*data-(?:item|film)-slug="[^"]*"[^>]*>/g) || [];
  for (const tag of tags) {
    const attr = n => { const m = tag.match(new RegExp('data-' + n + '="([^"]*)"')); return m ? decode(m[1]) : ''; };
    const s = attr('item-slug') || attr('film-slug');
    let t = attr('item-name') || attr('film-name') || attr('item-full-display-name') || s;
    let y = attr('film-release-year') || '';
    const m = t.match(/^(.*)\s\((\d{4})\)$/);
    if (m) { t = m[1]; y = y || m[2]; }
    if (s) films.push({ t, y, s });
  }
  let last = 1;
  for (const m of html.matchAll(/\/page\/(\d+)\//g)) last = Math.max(last, +m[1]);
  return { films, last: Math.min(last, MAX_PAGES) };
}

const sleep = ms => new Promise(res => setTimeout(res, ms));

// At most 4 requests to Letterboxd at a time, across all visitors.
let active = 0; const queue = [];
function limited(fn) {
  return new Promise((resolve, reject) => { queue.push([fn, resolve, reject]); pump(); });
}
function pump() {
  while (active < 4 && queue.length) {
    const [fn, resolve, reject] = queue.shift(); active++;
    fn().then(resolve, reject).finally(() => { active--; setTimeout(pump, GAP_MS); });
  }
}

// Returns page HTML, null for 404, or throws. Letterboxd answers 429/5xx when busy (retry with backoff).
// A 403 is usually its bot check, which retrying rarely clears, so callers can choose to give up quickly.
async function getPage(url, { tries = 5, retry403 = true } = {}) {
  for (let i = 0; i < tries; i++) {
    const r = await limited(() => fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9' } }));
    if (r.status === 404) return null;
    if (r.ok) return r.text();
    if (r.status === 403 && (!retry403 || i >= 2)) { const e = new Error('blocked'); e.blocked = true; throw e; }
    if (r.status === 403 || r.status === 429 || r.status >= 500) { await sleep(1000 * 2 ** i + Math.random() * 500); continue; }
    throw new Error('Letterboxd answered ' + r.status);
  }
  throw new Error('Letterboxd is limiting requests right now. Wait a minute and try again.');
}

async function getList(user, kind) {
  const key = user.toLowerCase() + '|' + kind;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const base = `https://letterboxd.com/${encodeURIComponent(user)}/${kind}/`;
  const first = await getPage(base);
  if (first === null) return { error: 'not_found' };
  const p1 = parsePage(first);
  const pages = [p1.films];
  let partial = false, next = 2;
  // Watched-film pages past the first are often behind Letterboxd's bot check: keep what loads.
  const opts = kind === 'films' ? { tries: 2, retry403: false } : {};
  async function worker() {
    while (next <= p1.last && !(partial && kind === 'films')) {
      const p = next++;
      try { const html = await getPage(`${base}page/${p}/`, opts); pages[p - 1] = html ? parsePage(html).films : []; }
      catch (e) { if (kind === 'films') { partial = true; return; } throw e; }
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  const seen = new Set(), films = [];
  for (const list of pages) for (const f of list || []) if (!seen.has(f.s)) { seen.add(f.s); films.push(f); }
  const data = { user, kind, films, partial };
  cache.set(key, { at: Date.now(), data });
  return data;
}

// Has this person logged this film? letterboxd.com/USER/film/SLUG/ exists only if they have.
const seenCache = new Map();
async function hasSeen(user, slug) {
  const key = user.toLowerCase() + '|' + slug;
  const hit = seenCache.get(key);
  if (hit && Date.now() - hit.at < 6 * CACHE_MS) return hit.v;
  let v;
  try { v = (await getPage(`https://letterboxd.com/${encodeURIComponent(user)}/film/${encodeURIComponent(slug)}/`, { tries: 3 })) !== null; }
  catch (e) { return null; }
  seenCache.set(key, { at: Date.now(), v });
  return v;
}

// Posters: the film page lists its poster image. Remember each one in posters.json so it's looked up once.
const POSTER_FILE = path.join(__dirname, 'posters.json');
let posters = {};
try { posters = JSON.parse(fs.readFileSync(POSTER_FILE, 'utf8')); } catch (e) {}
let posterSaveTimer = null;
const savePosters = () => { clearTimeout(posterSaveTimer); posterSaveTimer = setTimeout(() => fs.writeFile(POSTER_FILE, JSON.stringify(posters), () => {}), 2000); };
const posterLookups = new Map();
function posterUrl(slug) {
  if (slug in posters) return Promise.resolve(posters[slug]);
  if (posterLookups.has(slug)) return posterLookups.get(slug);
  const job = (async () => {
    const html = await getPage(`https://letterboxd.com/film/${encodeURIComponent(slug)}/`, { tries: 3 });
    const m = html && html.match(/"image":"(https:\/\/a\.ltrbxd\.com\/resized\/[^"]+)"/);
    posters[slug] = m ? m[1].replace(/\\\//g, '/') : '';
    savePosters();
    return posters[slug];
  })().finally(() => posterLookups.delete(slug));
  posterLookups.set(slug, job);
  return job;
}
async function getImage(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Referer': 'https://letterboxd.com/' } });
  if (!r.ok) return null;
  return { type: r.headers.get('content-type') || 'image/jpeg', body: Buffer.from(await r.arrayBuffer()) };
}

const send = (res, code, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/' || url.pathname === '/index.html') {
    return fs.readFile(INDEX, (err, buf) => err ? send(res, 500, 'Missing public/index.html', 'text/plain') : send(res, 200, buf.toString(), 'text/html; charset=utf-8'));
  }
  if (url.pathname === '/api/list') {
    const user = (url.searchParams.get('user') || '').trim();
    const kind = url.searchParams.get('kind') === 'films' ? 'films' : 'watchlist';
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(user)) return send(res, 400, { error: 'bad_username' });
    try {
      const data = await getList(user, kind);
      if (data.error) return send(res, 404, data);
      console.log(`${user} ${kind}: ${data.films.length} films${data.partial ? ' (partial)' : ''}`);
      return send(res, 200, data);
    } catch (e) {
      console.error(user, kind, e.message);
      return send(res, 502, { error: 'fetch_failed', message: e.message });
    }
  }
  if (url.pathname === '/api/poster') {
    const slug = url.searchParams.get('slug') || '';
    if (!/^[a-z0-9-]{1,120}$/.test(slug)) return send(res, 400, 'bad slug', 'text/plain');
    try {
      const big = await posterUrl(slug);
      if (!big) return send(res, 404, 'no poster', 'text/plain');
      const img = (await getImage(big.replace('-0-600-0-900-crop', '-0-300-0-450-crop'))) || (await getImage(big));
      if (!img) return send(res, 404, 'no poster', 'text/plain');
      res.writeHead(200, { 'Content-Type': img.type, 'Cache-Control': 'public, max-age=2592000' });
      return res.end(img.body);
    } catch (e) { return send(res, 502, 'poster failed', 'text/plain'); }
  }
  if (url.pathname === '/api/seen') {
    const user = (url.searchParams.get('user') || '').trim();
    const slugs = (url.searchParams.get('slugs') || '').split(',').filter(x => /^[a-z0-9-]{1,120}$/.test(x)).slice(0, 50);
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(user)) return send(res, 400, { error: 'bad_username' });
    const out = {};
    await Promise.all(slugs.map(async s => { out[s] = await hasSeen(user, s); }));
    return send(res, 200, { user, seen: out });
  }
  send(res, 404, 'Not found', 'text/plain');
}).listen(PORT, () => console.log(`Watchlist Overlap running at http://localhost:${PORT}`));
