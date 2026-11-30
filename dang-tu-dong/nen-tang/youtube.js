'use strict';
// YOUTUBE — CỔNG SẴN SÀNG (YouTube Data API v3). Chưa chạy thật: cần điền khóa OAuth rồi chạy "kiem-tra".
// Cần trong .env:
//   YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN  (tạo ở Google Cloud Console, quyền youtube.upload + youtube)
//   YT_DONG_NHAC  (dòng ghi nguồn nhạc thêm cuối mô tả, không bắt buộc)
// Cách làm: tải video (riêng tư) + publishAt = giờ hẹn → YouTube tự công khai đúng giờ; sau đó gắn ảnh bìa.
const fs = require('fs');
const { goi, ngu, LoiApi, layMoTaFacebook, layTieuDe } = require('../lib');

function cauHinh(env) {
  const c = {
    clientId: env.YT_CLIENT_ID, clientSecret: env.YT_CLIENT_SECRET, refreshToken: env.YT_REFRESH_TOKEN,
    dongNhac: env.YT_DONG_NHAC || '',
    oauthBase: env.YT_OAUTH_BASE || 'https://oauth2.googleapis.com',
    apiBase: env.YT_API_BASE || 'https://www.googleapis.com',
  };
  if (!c.clientId || !c.clientSecret || !c.refreshToken)
    throw new Error('YouTube: CHƯA GẮN API — cần YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN trong .env (xem README mục YouTube).');
  return c;
}
async function layAccessToken(c) {
  if (c._tok && c._het > Date.now() + 60000) return c._tok;
  const body = new URLSearchParams({ grant_type: 'refresh_token', client_id: c.clientId, client_secret: c.clientSecret, refresh_token: c.refreshToken });
  const r = await goi(`${c.oauthBase}/token`, { method: 'POST', body });
  c._tok = r.access_token; c._het = Date.now() + (r.expires_in || 3600) * 1000;
  return c._tok;
}
async function kiemTra(c, log) {
  const t = await layAccessToken(c);
  const r = await goi(`${c.apiBase}/youtube/v3/channels?part=snippet&mine=true`, { headers: { Authorization: `Bearer ${t}` } });
  const k = r.items && r.items[0];
  if (!k) throw new Error('YouTube: tài khoản này không có kênh');
  log(`YouTube: kênh OK — ${k.snippet.title} (${k.id})`);
}
const moTa = (c, b) => [layMoTaFacebook(b.noiDungB), c.dongNhac].filter(Boolean).join('\n\n');

async function dangMotBai(c, b, s, luu, log) {
  const t = await layAccessToken(c);
  if (!s.videoId) {
    const size = fs.statSync(b.video).size;
    const meta = {
      snippet: { title: `${layTieuDe(layMoTaFacebook(b.noiDungB))} #shorts`.slice(0, 100), description: moTa(c, b), categoryId: '22' },
      status: { privacyStatus: 'private', publishAt: new Date(b.unix * 1000).toISOString(), selfDeclaredMadeForKids: false },
    };
    if (!s.uploadUrl) {
      const r = await fetch(`${c.apiBase}/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status`, {
        method: 'POST', body: JSON.stringify(meta),
        headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'video/mp4' },
      });
      if (!r.ok) throw new LoiApi(`YouTube mở phiên tải lỗi: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`, r.status);
      s.uploadUrl = r.headers.get('location'); s.buoc = 'bat-dau'; luu();
    }
    for (let lan = 0; lan < 5 && !s.videoId; lan++) {
      try {
        const r = await fetch(s.uploadUrl, { method: 'PUT', body: fs.readFileSync(b.video), headers: { 'Content-Type': 'video/mp4' }, signal: AbortSignal.timeout(900000) });
        const j = await r.json().catch(() => ({}));
        if (r.ok && j.id) { s.videoId = j.id; s.buoc = 'da-hen'; luu(); log(`  Tải + hẹn giờ: xong (video ${j.id})`); break; }
        if (r.status < 500) throw new LoiApi(`YouTube tải lỗi: HTTP ${r.status} ${JSON.stringify(j).slice(0, 200)}`, r.status);
      } catch (e) { if (e instanceof LoiApi) throw e; }
      await ngu(5000 * (lan + 1));
    }
    if (!s.videoId) throw new Error('YouTube: tải video thất bại');
  }
  if (s.buoc === 'da-hen') {
    if (b.anhBia) {
      try {
        await goi(`${c.apiBase}/upload/youtube/v3/thumbnails/set?videoId=${s.videoId}`, {
          method: 'POST', body: fs.readFileSync(b.anhBia),
          headers: { Authorization: `Bearer ${await layAccessToken(c)}`, 'Content-Type': /\.png$/i.test(b.anhBia) ? 'image/png' : 'image/jpeg' },
        });
        s.anhBia = 'ok'; log('  Ảnh bìa: xong');
      } catch (e) { s.anhBia = 'loi: ' + e.message; log(`  CẢNH BÁO ảnh bìa: ${e.message}`); }
    } else { s.anhBia = 'khong-co'; log('  CẢNH BÁO: không có ảnh bìa P'); }
    s.buoc = 'xong'; luu();
    log('  Nhớ: xóa phụ đề tự động sau khi video công khai (YouTube không cho tắt qua API).');
  }
}

module.exports = {
  ten: 'youtube',
  daSanSang: false, // chuyển thành true sau khi chạy "kiem-tra" thành công với khóa thật
  gioiHanLich: { sauItPhut: 20, xaNhatNgay: 180 },
  gioiHanMoiNgay: 6, // hạn mức API mặc định ~6 video/ngày (10.000 điểm, mỗi video 1.600)
  cauHinh, kiemTra, dangMotBai,
};
