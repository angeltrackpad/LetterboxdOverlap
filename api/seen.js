// GET /api/seen?user=NAME&slugs=a,b,c  ->  { user, seen: { slug: true | false | null } }
const { hasSeen, query, send } = require('../lib/letterboxd');

module.exports = async (req, res) => {
  const q = query(req);
  const user = (q.get('user') || '').trim();
  const slugs = (q.get('slugs') || '').split(',').filter(x => /^[a-z0-9-]{1,120}$/.test(x)).slice(0, 50);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(user)) return send(res, 400, { error: 'bad_username' });
  const out = {};
  await Promise.all(slugs.map(async s => { out[s] = await hasSeen(user, s); }));
  return send(res, 200, { user, seen: out }, 'public, max-age=0, s-maxage=3600');
};
