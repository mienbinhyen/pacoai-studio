'use strict';
// TIKTOK — CỔNG ĐỂ SẴN (TikTok Content Posting API). Chưa dùng được cho đến khi app TikTok được duyệt.
// Lưu ý quan trọng:
//   - App chưa qua duyệt (audit) chỉ đăng được ở chế độ RIÊNG TƯ (SELF_ONLY).
//   - API KHÔNG có hẹn giờ → muốn đăng đúng giờ phải chạy lệnh "dang" bằng lịch máy chủ (cron) đúng giờ đó.
//   - Chú thích dùng phần "TIKTOK (không link)" của file B.
// Cần trong .env: TT_CLIENT_KEY, TT_CLIENT_SECRET, TT_REFRESH_TOKEN (quyền video.publish)
const fs = require('fs');
const { goi, ngu, LoiApi, layMoTaTiktok } = require('../lib');

function cauHinh(env) {
  const c = {
    clientKey: env.TT_CLIENT_KEY, clientSecret: env.TT_CLIENT_SECRET, refreshToken: env.TT_REFRESH_TOKEN,
    privacy: env.TT_PRIVACY || 'PUBLIC_TO_EVERYONE',
    apiBase: env.TT_API_BASE || 'https://open.tiktokapis.com',
  };
  if (!c.clientKey || !c.clientSecret || !c.refreshToken)
    throw new Error('TikTok: CHƯA GẮN API — cần TT_CLIENT_KEY, TT_CLIENT_SECRET, TT_REFRESH_TOKEN trong .env và app phải được TikTok duyệt (xem README mục TikTok).');
  return c;
}
async function layAccessToken(c) {
  if (c._tok && c._het > Date.now() + 60000) return c._tok;
  const body = new URLSearchParams({ client_key: c.clientKey, client_secret: c.clientSecret, grant_type: 'refresh_token', refresh_token: c.refreshToken });
  const r = await goi(`${c.apiBase}/v2/oauth/token/`, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  c._tok = r.access_token; c._het = Date.now() + (r.expires_in || 86400) * 1000;
  return c._tok;
}
async function kiemTra(c, log) {
  const t = await layAccessToken(c);
  const r = await goi(`${c.apiBase}/v2/post/publish/creator_info/query/`, { method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json; charset=UTF-8' } });
  const d = r.data || {};
  log(`TikTok: tài khoản OK — ${d.creator_nickname || d.creator_username || '?'} | quyền riêng tư cho phép: ${(d.privacy_level_options || []).join(', ')}`);
  if (!(d.privacy_level_options || []).includes(c.privacy)) log(`TikTok CẢNH BÁO: chưa được đăng chế độ ${c.privacy} (app có thể chưa được duyệt).`);
}

// TikTok không hẹn giờ qua API: lệnh "dang" chỉ đăng các bài ĐÃ ĐẾN GIỜ (b.unix <= bây giờ), bài chưa đến giờ để lại.
async function dangMotBai(c, b, s, luu, log) {
  if (b.unix > Date.now() / 1000 + 120) { s.choDenGio = true; log(`  Chưa đến giờ (${b.ngay} ${b.gio}) — để lại, chạy cron đúng giờ.`); return; }
  const t = await layAccessToken(c);
  const size = fs.statSync(b.video).size;
  if (!s.publishId) {
    const r = await goi(`${c.apiBase}/v2/post/publish/video/init/`, {
      method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({
        post_info: { title: layMoTaTiktok(b.noiDungB).slice(0, 2200), privacy_level: c.privacy, disable_comment: false, disable_duet: false, disable_stitch: false, video_cover_timestamp_ms: 1000 },
        source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: size, total_chunk_count: 1 },
      }),
    });
    Object.assign(s, { publishId: r.data.publish_id, uploadUrl: r.data.upload_url, buoc: 'bat-dau' }); luu();
  }
  if (s.buoc === 'bat-dau') {
    const r = await fetch(s.uploadUrl, { method: 'PUT', body: fs.readFileSync(b.video), headers: { 'Content-Type': 'video/mp4', 'Content-Range': `bytes 0-${size - 1}/${size}` } });
    if (!r.ok) throw new LoiApi(`TikTok tải lỗi HTTP ${r.status}`, r.status);
    s.buoc = 'da-tai'; luu(); log('  Tải video: xong, đang chờ TikTok xử lý');
  }
  if (s.buoc === 'da-tai') {
    for (let i = 0; i < 60; i++) {
      const r = await goi(`${c.apiBase}/v2/post/publish/status/fetch/`, { method: 'POST', headers: { Authorization: `Bearer ${await layAccessToken(c)}`, 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify({ publish_id: s.publishId }) });
      const stt = r.data && r.data.status;
      if (stt === 'PUBLISH_COMPLETE') { s.buoc = 'xong'; luu(); log('  Đã đăng TikTok'); return; }
      if (stt === 'FAILED') throw new Error(`TikTok báo lỗi: ${r.data.fail_reason}`);
      await ngu(5000);
    }
    throw new Error('TikTok: quá thời gian chờ xử lý (chạy lại để kiểm tra tiếp)');
  }
}

module.exports = {
  ten: 'tiktok',
  daSanSang: false,
  khongHenGio: true, // đăng khi đến giờ (dùng cron)
  gioiHanLich: { sauItPhut: -100000, xaNhatNgay: 60 },
  gioiHanMoiNgay: 15,
  cauHinh, kiemTra, dangMotBai,
};
