'use strict';
// Giả lập YouTube Data API v3 (OAuth + tải resumable + ảnh bìa) để test cổng YouTube.
const http = require('http');
function taoMockYT() {
  const st = { videos: [], thumbs: [], meta: [] };
  const server = http.createServer((req, res) => {
    const ch = []; req.on('data', c => ch.push(c)); req.on('end', () => {
      const body = Buffer.concat(ch); const u = new URL(req.url, 'http://x'); const p = u.pathname;
      const json = (c, o, h = {}) => { res.writeHead(c, { 'Content-Type': 'application/json', ...h }); res.end(JSON.stringify(o)); };
      if (p === '/token') {
        const f = new URLSearchParams(body.toString());
        if (f.get('refresh_token') !== 'RT') return json(400, { error: 'invalid_grant' });
        return json(200, { access_token: 'AT', expires_in: 3600 });
      }
      if (req.headers.authorization !== 'Bearer AT' && !p.startsWith('/up/')) return json(401, { error: { message: 'bad auth', code: 401 } });
      if (p === '/youtube/v3/channels') return json(200, { items: [{ id: 'UC5x', snippet: { title: 'Đường Đến Bình Yên' } }] });
      if (p === '/upload/youtube/v3/videos') {
        const m = JSON.parse(body.toString()); st.meta.push(m);
        return json(200, {}, { Location: `http://127.0.0.1:${server.address().port}/up/${st.meta.length}` });
      }
      if (p.startsWith('/up/') && req.method === 'PUT') { const id = 'yt' + p.split('/')[2]; st.videos.push({ id, size: body.length }); return json(200, { id }); }
      if (p === '/upload/youtube/v3/thumbnails/set') { st.thumbs.push(u.searchParams.get('videoId')); return json(200, { items: [{}] }); }
      json(404, { error: { message: 'nf ' + p, code: 404 } });
    });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, st, port: server.address().port })));
}
module.exports = { taoMockYT };
