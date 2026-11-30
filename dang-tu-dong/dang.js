#!/usr/bin/env node
'use strict';
/*
  ĐĂNG TỰ ĐỘNG VIDEO PACOBOOKS — Facebook (chạy thật) · YouTube, TikTok (cổng để sẵn)
  Cú pháp:  node dang.js <nền tảng> <lệnh> [tùy chọn]
    nền tảng: facebook | youtube | tiktok | tat-ca
    lệnh:     kiem-tra   kiểm tra khóa API + tài khoản
              xem-truoc  in lịch dự kiến, KHÔNG đăng
              dang       tải lên + hẹn giờ thật
  Tùy chọn:
    --thu-muc <đường dẫn>   thư mục chứa bài (mặc định ./hang-doi)
    --bat-dau YYYY-MM-DD    ngày đăng bài đầu tiên (bỏ trống = nối tiếp lần trước của nền tảng đó)
    --gio HH:MM             giờ của bài đầu tiên (mặc định nối tiếp vòng giờ lần trước)
    --chuyen-file           đăng xong chuyển file sang ./da-dang (chỉ dùng khi đăng 1 nền tảng)
  Xem README.md để biết chi tiết.
*/
const fs = require('fs');
const path = require('path');
const L = require('./lib');

const GOC = __dirname;
const NEN_TANG = {
  facebook: require('./nen-tang/facebook'),
  youtube: require('./nen-tang/youtube'),
  tiktok: require('./nen-tang/tiktok'),
};
const FILE_LOG = path.join(GOC, 'nhat-ky.log');
const fileTT = nt => path.join(GOC, `trang-thai-${nt}.json`);

function log(...a) {
  const dong = `[${new Date().toISOString()}] ${a.join(' ')}`;
  console.log(dong);
  try { fs.appendFileSync(FILE_LOG, dong + '\n'); } catch {}
}
function thamSo(argv) {
  const o = { nenTang: argv[0], lenh: argv[1], thuMuc: path.join(GOC, 'hang-doi'), chuyenFile: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--thu-muc') o.thuMuc = path.resolve(argv[++i]);
    else if (a === '--bat-dau') o.batDau = argv[++i];
    else if (a === '--gio') o.gio = argv[++i];
    else if (a === '--chuyen-file') o.chuyenFile = true;
    else throw new Error(`Tham số lạ: ${a}`);
  }
  return o;
}

function chuanBiLich(nt, lc, o, st) {
  const { ds, loi } = L.docHangDoi(o.thuMuc);
  const daXong = b => st.bai[L.khoaBai(b)]?.buoc === 'xong';
  const conLai = ds.filter(b => !daXong(b));
  const dangDo = conLai.filter(b => st.bai[L.khoaBai(b)]?.unix);
  const moi = conLai.filter(b => !st.bai[L.khoaBai(b)]?.unix);
  const khung = L.cacKhungGio(lc);
  let batDau = o.batDau, viTri = st.viTriGio || 0;
  if (!batDau && moi.length) {
    if (!st.ngayCuoi) throw new Error(`${nt}: lần đầu chạy cần --bat-dau YYYY-MM-DD (ngày đăng bài đầu tiên)`);
    batDau = L.congNgay(st.ngayCuoi, 1);
  }
  if (o.gio) {
    viTri = khung.indexOf(o.gio);
    if (viTri < 0) throw new Error(`Giờ ${o.gio} không nằm trong khung ${khung.join(', ')}`);
  }
  const lichMoi = moi.length ? L.lapLich(moi, batDau, lc, viTri) : [];
  const lichCu = dangDo.map(b => ({ ...b, ...st.bai[L.khoaBai(b)] }));
  const lich = [...lichCu, ...lichMoi].sort((a, b) => a.unix - b.unix);
  return { lich, loi, boQua: ds.length - conLai.length, viTriSau: (viTri + lichMoi.length) % khung.length, khung, lichMoi };
}

async function chayNenTang(nt, o, env) {
  const P = NEN_TANG[nt];
  const c = P.cauHinh(env);
  if (o.lenh === 'kiem-tra') { await P.kiemTra(c, log); return 0; }

  const lc = L.cauHinhLich(env);
  const FT = fileTT(nt);
  const st = L.docTrangThai(FT);
  const { lich, loi, boQua, viTriSau, khung, lichMoi } = chuanBiLich(nt, lc, o, st);
  loi.forEach(x => log(`${nt} LỖI HÀNG ĐỢI: ${x}`));
  if (boQua) log(`${nt}: bỏ qua ${boQua} bài đã đăng trước đó.`);
  if (!lich.length) { log(`${nt}: không có bài nào cần đăng.`); return 0; }
  log(`${nt}: lịch dự kiến ${lich.length} bài (khung ${khung[0]}–${khung[khung.length - 1]}):`);
  for (const b of lich) log(`  Bài ${b.stt}: ${b.ngay} ${b.gio} | ${path.basename(b.video)} | bìa ${b.anhBia ? path.basename(b.anhBia) : 'KHÔNG CÓ'}`);
  const loiLich = L.kiemTraLich(lich, P.gioiHanLich);
  if (loiLich.length) { loiLich.forEach(x => log(`${nt} LỖI LỊCH: ${x}`)); throw new Error(`${nt}: lịch không hợp lệ, chưa đăng gì.`); }
  if (lich.length > P.gioiHanMoiNgay) log(`${nt} CẢNH BÁO: quá ${P.gioiHanMoiNgay} bài/ngày theo giới hạn API, có thể bị từ chối.`);
  if (!P.daSanSang) log(`${nt} CẢNH BÁO: cổng này chưa chạy thật lần nào — chạy "kiem-tra" trước.`);
  if (o.lenh === 'xem-truoc') { log(`${nt}: xem trước xong — CHƯA đăng gì.`); return 0; }

  await P.kiemTra(c, log);
  let ok = 0, hong = 0;
  for (const b of lich) {
    const k = L.khoaBai(b);
    const s = st.bai[k] = st.bai[k] || {};
    Object.assign(s, { stt: b.stt, ngay: b.ngay, gio: b.gio, unix: b.unix });
    L.ghiTrangThai(FT, st);
    log(`${nt} — Bài ${b.stt} → ${b.ngay} ${b.gio}`);
    try {
      await P.dangMotBai(c, b, s, () => L.ghiTrangThai(FT, st), log);
      if (s.buoc === 'xong') {
        ok++;
        if (o.chuyenFile) {
          const dich = path.join(GOC, 'da-dang'); fs.mkdirSync(dich, { recursive: true });
          for (const f of [b.video, b.baiDang, b.anhBia].filter(Boolean))
            try { fs.renameSync(f, path.join(dich, path.basename(f))); } catch (e) { log(`  Không chuyển được ${path.basename(f)}: ${e.message}`); }
        }
      }
    } catch (e) { hong++; log(`  LỖI bài ${b.stt}: ${e.message} — chạy lại sẽ làm tiếp từ bước dở, không đăng trùng.`); }
  }
  if (lichMoi.length) {
    st.ngayCuoi = [st.ngayCuoi, ...lichMoi.map(b => b.ngay)].filter(Boolean).sort().pop();
    st.viTriGio = viTriSau;
  }
  L.ghiTrangThai(FT, st);
  log(`${nt} KẾT QUẢ: ${ok} bài xong, ${hong} bài lỗi, ${lich.length - ok - hong} bài chờ.`);
  return hong ? 2 : 0;
}

async function main() {
  const o = thamSo(process.argv.slice(2));
  const ds = o.nenTang === 'tat-ca' ? Object.keys(NEN_TANG) : [o.nenTang];
  if (!ds.every(n => NEN_TANG[n]) || !['kiem-tra', 'xem-truoc', 'dang'].includes(o.lenh)) {
    console.log('Cú pháp: node dang.js <facebook|youtube|tiktok|tat-ca> <kiem-tra|xem-truoc|dang> [--bat-dau YYYY-MM-DD] [--gio HH:MM]');
    process.exit(1);
  }
  if (o.chuyenFile && ds.length > 1) throw new Error('--chuyen-file chỉ dùng khi đăng 1 nền tảng');
  const env = L.layEnv(GOC);
  let ma = 0;
  for (const nt of ds) {
    try { ma = Math.max(ma, await chayNenTang(nt, o, env)); }
    catch (e) {
      if (o.nenTang === 'tat-ca' && /CHƯA GẮN API/.test(e.message)) { log(`${nt}: bỏ qua (chưa gắn API).`); continue; }
      log(`${nt} DỪNG: ${e.message}`); ma = Math.max(ma, 1);
      if (o.nenTang !== 'tat-ca') break;
    }
  }
  process.exitCode = ma;
}
main().catch(e => { log('DỪNG: ' + e.message); process.exit(1); });
