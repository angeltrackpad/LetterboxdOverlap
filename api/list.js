// GET /api/list?user=NAME&kind=watchlist|films  ->  { user, kind, films: [{ t, y, s }], partial }
const { getList, query, send } = require('../lib/letterboxd');

module.exports = async (req, res) => {
  const q = query(req);
  const user = (q.get('user') || '').trim();
  const kind = q.get('kind') === 'films' ? 'films' : 'watchlist';
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(user)) return send(res, 400, { error: 'bad_username' });
  try {
    const data = await getList(user, kind);
    if (data.error) return send(res, 404, data);
    console.log(`${user} ${kind}: ${data.films.length} films${data.partial ? ' (partial)' : ''}`);
    // Let Vercel's cache reuse a list for 30 minutes
    return send(res, 200, data, 'public, max-age=0, s-maxage=1800');
  } catch (e) {
    console.error(user, kind, e.message);
    return send(res, 502, { error: 'fetch_failed', message: e.message });
  }
};
