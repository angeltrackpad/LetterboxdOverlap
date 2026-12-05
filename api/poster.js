// GET /api/poster?slug=SLUG  ->  the film's poster image
const { posterUrl, getImage, query, send } = require('../lib/letterboxd');

module.exports = async (req, res) => {
  const slug = query(req).get('slug') || '';
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) return send(res, 400, 'bad slug', 'no-store', 'text/plain');
  try {
    const big = await posterUrl(slug);
    if (!big) return send(res, 404, 'no poster', 'public, max-age=86400', 'text/plain');
    const img = (await getImage(big.replace('-0-600-0-900-crop', '-0-300-0-450-crop'))) || (await getImage(big));
    if (!img) return send(res, 404, 'no poster', 'public, max-age=3600', 'text/plain');
    return send(res, 200, img.body, 'public, max-age=2592000, s-maxage=2592000', img.type);
  } catch (e) {
    return send(res, 502, 'poster failed', 'no-store', 'text/plain');
  }
};
