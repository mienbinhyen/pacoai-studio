'use strict';
// FACEBOOK — đăng Reels lên Trang qua Graph API, hẹn giờ, gắn ảnh bìa.
// Cần trong .env: FB_PAGE_ID, FB_PAGE_TOKEN (Page Access Token dài hạn, quyền pages_manage_posts, pages_read_engagement, pages_show_list)
const fs = require('fs');
const path = require('path');
const { goi, ngu, LoiApi, layMoTaFacebook } = require('../lib');

const MA_TAM_THOI = [1, 2, 4, 17, 32, 341, 368];
const tamThoi = (s, b) => s >= 500 || s === 429 || !!(b && b.error && (b.error.is_transient || MA_TAM_THOI.includes(b.error.code)));

function cauHinh(env) {
  const c = {
    pageId: env.FB_PAGE_ID || env.PAGE_ID,
    token: env.FB_PAGE_TOKEN || env.PAGE_TOKEN,
    version: env.FB_GRAPH_VERSION || env.GRAPH_VERSION || 'v21.0',
    graphBase: env.FB_GRAPH_BASE || env.GRAPH_BASE || 'https://graph.facebook.com',
    ruploadBase: env.FB_RUPLOAD_BASE || env.RUPLOAD_BASE || 'https://rupload.facebook.com',
  };
  if (!c.pageId || !c.token) throw new Error('Facebook: thiếu FB_PAGE_ID hoặc FB_PAGE_TOKEN trong .env');
  return c;
}

function url(c, duong, params = {}) {
  const u = new URL(`${c.graphBase}/${c.version}/${duong}`);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
  return u.toString();
}
const get = (c, duong, p = {}) => goi(url(c, duong, { ...p, access_token: c.token }), {}, 4, tamThoi);
function post(c, duong, p = {}) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...p, access_token: c.token })) if (v !== undefined && v !== null) body.set(k, String(v));
  return goi(url(c, duong), { method: 'POST', body }, 4, tamThoi);
}
const trangThaiVideo = (c, id) => get(c, id, { fields: 'status' });

async function kiemTra(c, log) {
  const an = c.token.slice(0, 6) + '…' + c.token.slice(-4);
  log(`Facebook: mã ${an} | Trang ${c.pageId}`);
  const me = await get(c, 'me', { fields: 'id,name' });
  if (String(me.id) !== String(c.pageId)) throw new Error(`Mã này KHÔNG phải mã của Trang ${c.pageId} (đang là ${me.name} ${me.id}). Cần Page Access Token đúng Trang.`);
  log(`Facebook: Trang OK — ${me.name}`);
  try { await get(c, `${c.pageId}/video_reels`, { limit: 1 }); log('Facebook: quyền đọc Reels OK'); }
  catch (e) { log(`Facebook CẢNH BÁO quyền đọc Reels: ${e.message}`); }
}

async function taiFile(c, videoId, file) {
  const size = fs.statSync(file).size;
  const dich = `${c.ruploadBase}/video-upload/${c.version}/${videoId}`;
  for (let lan = 0; lan < 5; lan++) {
    let offset = 0;
    if (lan > 0) {
      try {
        const st = await trangThaiVideo(c, videoId);
        const up = st?.status?.uploading_phase || {};
        offset = Number(up.bytes_transfered ?? up.bytes_transferred ?? 0);
        if (offset >= size) return;
      } catch { offset = 0; }
    }
    try {
      await goi(dich, {
        method: 'POST', timeout: 600000,
        headers: { Authorization: `OAuth ${c.token}`, offset: String(offset), file_size: String(size), 'Content-Type': 'application/octet-stream' },
        body: fs.readFileSync(file).subarray(offset),
      }, 1, tamThoi);
      return;
    } catch (e) {
      if (e instanceof LoiApi && !tamThoi(e.status, e.body)) throw e;
      await ngu(3000 * (lan + 1));
    }
  }
  throw new Error('Tải file lên thất bại sau nhiều lần thử');
}
async function choTaiXong(c, videoId, giay = 300) {
  const het = Date.now() + giay * 1000;
  while (Date.now() < het) {
    const s = (await trangThaiVideo(c, videoId)).status || {};
    const err = s.uploading_phase?.error || s.processing_phase?.error;
    if (err) throw new Error(`Facebook báo lỗi video: ${err.message || JSON.stringify(err)}`);
    if (s.video_status === 'error') throw new Error('Facebook báo video lỗi');
    if (s.uploading_phase?.status === 'complete') return;
    await ngu(3000);
  }
  throw new Error('Quá thời gian chờ tải xong');
}
async function datAnhBia(c, videoId, anh) {
  const fd = new FormData();
  fd.set('source', new Blob([fs.readFileSync(anh)], { type: /\.png$/i.test(anh) ? 'image/png' : 'image/jpeg' }), path.basename(anh));
  fd.set('is_preferred', 'true');
  fd.set('access_token', c.token);
  return goi(url(c, `${videoId}/thumbnails`), { method: 'POST', body: fd }, 4, tamThoi);
}

// Đăng 1 bài theo từng bước; s = trạng thái bài (lưu lại sau mỗi bước để chạy lại làm tiếp, không đăng trùng)
async function dangMotBai(c, b, s, luu, log) {
  if (!s.videoId) {
    const r = await post(c, `${c.pageId}/video_reels`, { upload_phase: 'start' });
    if (!r.video_id) throw new Error('Không nhận được video_id');
    Object.assign(s, { videoId: r.video_id, buoc: 'bat-dau' }); luu();
    log(`  Mở phiên tải: video ${s.videoId}`);
  }
  if (s.buoc === 'bat-dau') {
    await taiFile(c, s.videoId, b.video);
    s.buoc = 'da-tai'; luu(); log('  Tải video: xong');
  }
  if (s.buoc === 'da-tai') {
    await choTaiXong(c, s.videoId);
    try {
      await post(c, `${c.pageId}/video_reels`, {
        upload_phase: 'finish', video_id: s.videoId, video_state: 'SCHEDULED',
        scheduled_publish_time: b.unix, description: layMoTaFacebook(b.noiDungB),
      });
    } catch (e) {
      // Lần trước có thể đã hẹn giờ được nhưng mất kết nối → kiểm tra trước khi báo lỗi
      const pp = (await trangThaiVideo(c, s.videoId).catch(() => null))?.status?.publishing_phase;
      if (!(pp && /scheduled|published/i.test(`${pp.publish_status} ${pp.status}`))) throw e;
    }
    s.buoc = 'da-hen'; luu(); log('  Hẹn giờ: xong');
  }
  if (s.buoc === 'da-hen') {
    if (b.anhBia) {
      try { await datAnhBia(c, s.videoId, b.anhBia); s.anhBia = 'ok'; log('  Ảnh bìa: xong'); }
      catch (e) { s.anhBia = 'loi: ' + e.message; log(`  CẢNH BÁO ảnh bìa: ${e.message}`); }
    } else { s.anhBia = 'khong-co'; log('  CẢNH BÁO: không có ảnh bìa P'); }
    s.buoc = 'xong'; luu();
  }
}

module.exports = {
  ten: 'facebook',
  daSanSang: true,
  gioiHanLich: { sauItPhut: 20, xaNhatNgay: 75 },
  gioiHanMoiNgay: 30,
  cauHinh, kiemTra, dangMotBai,
  moTa: b => layMoTaFacebook(b.noiDungB),
};
