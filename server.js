// Watchlist Overlap — local server. No dependencies. Needs Node 18 or newer.
// Run: node server.js  then open http://localhost:3000
// On Vercel this file isn't used: Vercel serves public/ and runs the files in api/ itself.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const INDEX = path.join(__dirname, 'public', 'index.html');
const routes = {
  '/api/list': require('./api/list'),
  '/api/seen': require('./api/seen'),
  '/api/poster': require('./api/poster'),
};

http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  if (routes[pathname]) return routes[pathname](req, res);
  if (pathname === '/' || pathname === '/index.html') {
    return fs.readFile(INDEX, (err, buf) => {
      res.writeHead(err ? 500 : 200, { 'Content-Type': err ? 'text/plain' : 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(err ? 'Missing public/index.html' : buf);
    });
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
}).listen(PORT, () => console.log(`Watchlist Overlap running at http://localhost:${PORT}`));
