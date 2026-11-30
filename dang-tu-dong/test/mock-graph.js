'use strict';
// Máy chủ giả lập Graph API + rupload để test (không gọi Facebook thật).
const http = require('http');

function taoMock(opts = {}) {
  const PAGE = opts.pageId || '514372868423725';
  const TOKEN = opts.token || 'TESTTOKEN';
  const st = { videos: {}, finish: [], thumbs: [], calls: [], dem: 0, loi: { ...(opts.loi || {}) } };

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const u = new URL(req.url, 'http://x');
      const p = u.pathname;
      st.calls.push(`${req.method} ${p}`);
      const json = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      const err = (code, message, ecode = 100) => json(code, { error: { message, code: ecode, type: 'OAuthException' } });

      // Lấy token
      let token = u.searchParams.get('access_token');
      let form = null;
      const ct = req.headers['content-type'] || '';
      if (req.method === 'POST' && ct.includes('application/x-www-form-urlencoded')) {
        form = new URLSearchParams(body.toString()); token = form.get('access_token') || token;
      }
      if (req.method === 'POST' && ct.includes('multipart/form-data')) {
        const s = body.toString('latin1');
        const m = s.match(/name="access_token"\r\n\r\n([^\r]*)/); if (m) token = m[1];
        form = { multipart: s };
      }
      const auth = req.headers.authorization;
      if (auth) token = auth.replace(/^OAuth /, '');
      if (token !== TOKEN) return err(400, 'Invalid OAuth access token', 190);

      // rupload
      let m = p.match(/^\/video-upload\/v[\d.]+\/(\w+)$/);
      if (m && req.method === 'POST') {
        const v = st.videos[m[1]]; if (!v) return err(400, 'no video');
        if (st.loi.uploadMot) { st.loi.uploadMot = false; v.bytes += Math.floor(body.length / 2); return err(503, 'temporary upload failure', 2); }
        const offset = Number(req.headers.offset), size = Number(req.headers.file_size);
        if (offset !== v.bytes) return err(400, `bad offset ${offset} vs ${v.bytes}`);
        v.size = size; v.bytes = offset + body.length;
        if (v.bytes !== size) return err(400, 'size mismatch');
        return json(200, { success: true });
      }
      m = p.match(/^\/v[\d.]+\/(.+)$/); if (!m) return err(404, 'not found');
      const duong = m[1];

      if (req.method === 'GET' && duong === 'me') return json(200, opts.meId ? { id: opts.meId, name: 'Người dùng' } : { id: PAGE, name: 'Đường Đến Bình Yên' });
      if (req.method === 'GET' && duong === PAGE) return json(200, { id: PAGE, name: 'Đường Đến Bình Yên' });
      if (req.method === 'GET' && duong === `${PAGE}/video_reels`) return json(200, { data: [] });

      if (req.method === 'POST' && duong === `${PAGE}/video_reels`) {
        const phase = form.get('upload_phase');
        if (phase === 'start') {
          const id = String(900000 + (++st.dem));
          st.videos[id] = { bytes: 0, size: null, state: null };
          return json(200, { video_id: id, upload_url: `http://ignored/video-upload/v21.0/${id}` });
        }
        if (phase === 'finish') {
          const id = form.get('video_id'); const v = st.videos[id];
          if (!v || v.bytes !== v.size) return err(400, 'video not uploaded');
          if (form.get('video_state') !== 'SCHEDULED') return err(400, 'expect SCHEDULED');
          const t = Number(form.get('scheduled_publish_time'));
          if (!(t > Date.now() / 1000 + 600)) return err(400, 'scheduled time too soon', 100);
          if (v.state === 'scheduled') return err(400, 'already scheduled', 100);
          if (st.loi.finish500) { st.loi.finish500 = false; return err(500, 'An unexpected error has occurred', 2); }
          v.state = 'scheduled'; v.time = t; v.desc = form.get('description');
          st.finish.push({ id, t, desc: v.desc });
          if (st.loi.finishMatKetNoi) { st.loi.finishMatKetNoi = false; req.socket.destroy(); return; }
          return json(200, { success: true, post_id: 'p' + id });
        }
        return err(400, 'bad phase');
      }
      m = duong.match(/^(\d+)\/thumbnails$/);
      if (m && req.method === 'POST') {
        if (st.loi.thumb) return err(400, 'thumbnail not allowed', 100);
        const ok = /name="source"; filename="[^"]+"/.test(form.multipart) && /name="is_preferred"\r\n\r\ntrue/.test(form.multipart);
        if (!ok) return err(400, 'bad thumbnail form');
        st.thumbs.push(m[1]);
        return json(200, { success: true });
      }
      m = duong.match(/^(\d+)$/);
      if (m && req.method === 'GET') {
        const v = st.videos[m[1]]; if (!v) return err(400, 'no video');
        const up = v.size && v.bytes === v.size ? 'complete' : 'in_progress';
        return json(200, { id: m[1], status: { video_status: v.state === 'scheduled' ? 'ready' : 'upload_complete', uploading_phase: { status: up, bytes_transfered: v.bytes }, processing_phase: { status: 'in_progress' }, publishing_phase: { status: v.state ? 'complete' : 'not_started', publish_status: v.state || 'draft' } } });
      }
      return err(404, 'unknown ' + req.method + ' ' + duong);
    });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, st, port: server.address().port })));
}
module.exports = { taoMock };
