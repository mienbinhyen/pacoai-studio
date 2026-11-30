'use strict';
// Phần dùng chung cho mọi nền tảng: cấu hình, hàng đợi, lịch, trạng thái, gọi HTTP có thử lại.
const fs = require('fs');
const path = require('path');

// ---------- Cấu hình (.env + biến môi trường) ----------
function docEnv(file) {
  const env = {};
  if (!fs.existsSync(file)) return env;
  for (const dong of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = dong.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return env;
}
function layEnv(thuMucGoc) {
  const env = docEnv(path.join(thuMucGoc, '.env'));
  for (const [k, v] of Object.entries(process.env)) if (/^(FB_|YT_|TT_|PAGE_|GRAPH_|RUPLOAD_|TZ_OFFSET|GIO_|BUOC_)/.test(k) && v) env[k] = v;
  return env;
}
function cauHinhLich(env) {
  return { tz: env.TZ_OFFSET || '+07:00', gioDau: env.GIO_DAU || '19:30', gioCuoi: env.GIO_CUOI || '21:00', buoc: parseInt(env.BUOC_PHUT || '15', 10) };
}

// ---------- Hàng đợi ----------
// Mỗi bài: NN-CKBNN - ten.mp4 (bắt buộc), NN-BKBNN - ten.txt (bắt buộc), NN-PKBNN - ten.jpg (ảnh bìa, nên có)
function docHangDoi(thuMuc) {
  if (!fs.existsSync(thuMuc)) throw new Error(`Không thấy thư mục hàng đợi: ${thuMuc}`);
  const bai = {};
  for (const f of fs.readdirSync(thuMuc)) {
    const m = f.match(/^(\d{2,3})-([CBPK])KB\d+.*\.(mp4|txt|jpe?g|png)$/i);
    if (!m) continue;
    const stt = m[1], loai = m[2].toUpperCase(), duoi = m[3].toLowerCase();
    bai[stt] = bai[stt] || { stt };
    if (loai === 'C' && duoi === 'mp4') bai[stt].video = path.join(thuMuc, f);
    if (loai === 'B' && duoi === 'txt') bai[stt].baiDang = path.join(thuMuc, f);
    if (loai === 'P' && /jpe?g|png/.test(duoi)) bai[stt].anhBia = path.join(thuMuc, f);
  }
  const ds = Object.values(bai).sort((a, b) => parseInt(a.stt, 10) - parseInt(b.stt, 10));
  const loi = [];
  for (const b of ds) {
    if (!b.video) loi.push(`Bài ${b.stt}: thiếu video C (.mp4)`);
    if (!b.baiDang) loi.push(`Bài ${b.stt}: thiếu bài đăng B (.txt)`);
    else b.noiDungB = fs.readFileSync(b.baiDang, 'utf8');
  }
  return { ds: ds.filter(b => b.video && b.baiDang), loi };
}

// File B có 2 phần: "===== FACEBOOK / YOUTUBE =====" (có link) và "===== TIKTOK (không link) ====="
function chuanHoa(txt) { return String(txt || '').replace(/^﻿/, '').replace(/\r\n/g, '\n'); }
function layMoTaFacebook(txt) {
  txt = chuanHoa(txt);
  const m = txt.match(/=+\s*FACEBOOK[^\n]*=+\n([\s\S]*?)(?:\n=+\s*TIKTOK[\s\S]*|$)/i);
  return (m ? m[1] : txt.replace(/\n=+\s*TIKTOK[\s\S]*$/i, '')).trim();
}
function layMoTaTiktok(txt) {
  txt = chuanHoa(txt);
  const m = txt.match(/=+\s*TIKTOK[^\n]*=+\n([\s\S]*)$/i);
  if (m) return m[1].trim();
  // Không có phần TikTok: lấy phần Facebook và bỏ đường link
  return layMoTaFacebook(txt).split('\n').map(d => d.replace(/\s*👉\s*\S+\.(com|vn|net)\S*/gi, '').replace(/https?:\/\/\S+/g, '').trimEnd()).join('\n').trim();
}
// Dòng đầu của mô tả làm tiêu đề (bỏ dấu …)
function layTieuDe(moTa, toiDa = 90) {
  const d = chuanHoa(moTa).split('\n').map(x => x.trim()).find(Boolean) || '';
  return d.replace(/[….]+$/, '').slice(0, toiDa).trim();
}

// ---------- Lịch ----------
function phut(hhmm) {
  const m = String(hhmm).match(/^(\d{1,2}):(\d{2})$/);
  if (!m) throw new Error(`Giờ sai định dạng (cần HH:MM): ${hhmm}`);
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}
function dinhDangGio(p) { return `${String(Math.floor(p / 60)).padStart(2, '0')}:${String(p % 60).padStart(2, '0')}`; }
function cacKhungGio(lc) {
  const a = phut(lc.gioDau), b = phut(lc.gioCuoi);
  if (b < a || !(lc.buoc > 0)) throw new Error('Khung giờ hoặc bước phút không hợp lệ');
  const out = [];
  for (let p = a; p <= b; p += lc.buoc) out.push(dinhDangGio(p));
  return out;
}
function congNgay(ngay, n) {
  const [y, m, d] = ngay.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function sangUnix(ngay, gio, tz) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ngay)) throw new Error(`Ngày sai định dạng (cần YYYY-MM-DD): ${ngay}`);
  const t = Date.parse(`${ngay}T${gio}:00${tz}`);
  if (Number.isNaN(t)) throw new Error(`Không đọc được thời gian ${ngay} ${gio}`);
  return Math.floor(t / 1000);
}
function lapLich(ds, ngayBatDau, lc, viTriGio = 0) {
  const khung = cacKhungGio(lc);
  return ds.map((b, i) => {
    const ngay = congNgay(ngayBatDau, i);
    const gio = khung[(viTriGio + i) % khung.length];
    return { ...b, ngay, gio, unix: sangUnix(ngay, gio, lc.tz) };
  });
}
function kiemTraLich(lich, gioiHan = {}, nowSec = Math.floor(Date.now() / 1000)) {
  const sauIt = gioiHan.sauItPhut ?? 20, xaNhat = gioiHan.xaNhatNgay ?? 75;
  const loi = [], seen = new Set();
  for (const b of lich) {
    if (b.unix < nowSec + sauIt * 60) loi.push(`Bài ${b.stt}: giờ đăng ${b.ngay} ${b.gio} quá gần hoặc đã qua (cần sau ít nhất ${sauIt} phút)`);
    if (b.unix > nowSec + xaNhat * 86400) loi.push(`Bài ${b.stt}: giờ đăng ${b.ngay} ${b.gio} xa quá ${xaNhat} ngày`);
    if (seen.has(b.ngay)) loi.push(`Bài ${b.stt}: trùng ngày ${b.ngay}`);
    seen.add(b.ngay);
  }
  return loi;
}

// ---------- Trạng thái (chống đăng trùng, làm tiếp bước dở) ----------
function docTrangThai(file) {
  if (!fs.existsSync(file)) return { bai: {}, ngayCuoi: null, viTriGio: 0 };
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function ghiTrangThai(file, st) {
  const tam = file + '.tmp';
  fs.writeFileSync(tam, JSON.stringify(st, null, 2));
  fs.renameSync(tam, file);
}
function khoaBai(b) { return `${path.basename(b.video)}|${fs.statSync(b.video).size}`; }

// ---------- HTTP có thử lại ----------
const ngu = ms => new Promise(r => setTimeout(r, ms));
class LoiApi extends Error {
  constructor(msg, status, body) { super(msg); this.status = status; this.body = body; }
}
// laTamThoi(status, body) -> true thì thử lại
async function goi(url, opts = {}, lanThu = 4, laTamThoi = (s) => s >= 500 || s === 429) {
  let loiCuoi;
  for (let i = 0; i < lanThu; i++) {
    try {
      const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(opts.timeout || 120000) });
      const text = await r.text();
      let body; try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text.slice(0, 300) }; }
      if (r.ok && !body.error) return body;
      const e = body.error;
      const msg = e ? (typeof e === 'string' ? e : `${e.message} (code ${e.code}${e.error_subcode ? '/' + e.error_subcode : ''})`) : `HTTP ${r.status}`;
      loiCuoi = new LoiApi(msg, r.status, body);
      if (!laTamThoi(r.status, body)) throw loiCuoi;
    } catch (e) {
      if (e instanceof LoiApi && !laTamThoi(e.status, e.body)) throw e;
      loiCuoi = e;
    }
    if (i < lanThu - 1) await ngu(Math.min(30000, 2000 * 2 ** i));
  }
  throw loiCuoi;
}

module.exports = {
  layEnv, cauHinhLich, docHangDoi, layMoTaFacebook, layMoTaTiktok, layTieuDe,
  cacKhungGio, lapLich, kiemTraLich, sangUnix, congNgay,
  docTrangThai, ghiTrangThai, khoaBai, goi, ngu, LoiApi,
};
