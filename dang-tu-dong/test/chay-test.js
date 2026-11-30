'use strict';
// Chạy: node test/chay-test.js   (không cần mạng, dùng máy chủ giả lập)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { taoMock } = require('./mock-graph');
const L = require('../lib');

const GOC = path.join(__dirname, '..');
let dat = 0, truot = 0;
function kiem(dk, ten) { if (dk) { dat++; console.log('  ✔ ' + ten); } else { truot++; console.log('  ✘ ' + ten); } }

function ngayVN(offsetNgay) {
  const t = new Date(Date.now() + 7 * 3600e3 + offsetNgay * 86400e3);
  return t.toISOString().slice(0, 10);
}

// Tạo bản sao dự án sạch trong thư mục tạm + hàng đợi giả
function taoMoiTruong(soBai = 3, { thieuBia = [], baiTu = 13 } = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'fbdang-'));
  for (const f of ['dang.js', 'lib.js']) fs.copyFileSync(path.join(GOC, f), path.join(d, f));
  fs.mkdirSync(path.join(d, 'nen-tang'));
  for (const f of fs.readdirSync(path.join(GOC, 'nen-tang'))) fs.copyFileSync(path.join(GOC, 'nen-tang', f), path.join(d, 'nen-tang', f));
  const q = path.join(d, 'hang-doi'); fs.mkdirSync(q);
  for (let i = 0; i < soBai; i++) {
    const n = String(baiTu + i).padStart(2, '0');
    fs.writeFileSync(path.join(q, `${n}-CKB${n} - bai-${n}.mp4`), Buffer.alloc(200000 + i * 1000, i + 1));
    fs.writeFileSync(path.join(q, `${n}-BKB${n} - bai-${n}.txt`),
      `﻿===== FACEBOOK / YOUTUBE =====\r\nTiêu đề bài ${n}…\r\n\r\nNội dung có link 👉 duongdenbinhyen.com\r\n\r\n#duongdenbinhyen\r\n\r\n===== TIKTOK (không link) =====\r\nKHÔNG ĐƯỢC LẤY PHẦN NÀY ${n}\r\n`);
    if (!thieuBia.includes(n)) fs.writeFileSync(path.join(q, `${n}-PKB${n} - bai-${n}.jpg`), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]));
  }
  return d;
}
function chay(d, port, args, envThem = {}) {
  return new Promise(r => {
    execFile('node', [path.join(d, 'dang.js'), ...(args[0] === 'tat-ca' || args[0] === 'youtube' || args[0] === 'tiktok' ? args : ['facebook', ...args])], {
      env: { ...process.env, FB_PAGE_ID: '514372868423725', FB_PAGE_TOKEN: 'TESTTOKEN', GRAPH_BASE: `http://127.0.0.1:${port}`, RUPLOAD_BASE: `http://127.0.0.1:${port}`, ...envThem },
      timeout: 120000,
    }, (e, out, er) => r({ code: e ? e.code : 0, out: out + er }));
  });
}

(async () => {
  console.log('1) Hàm thuần');
  kiem(L.layMoTaFacebook('===== FACEBOOK / YOUTUBE =====\nA\nB\n\n===== TIKTOK (không link) =====\nC').trim() === 'A\nB', 'Lấy đúng phần FACEBOOK, bỏ phần TIKTOK');
  kiem(L.layMoTaFacebook('Chỉ có 1 phần\n#tag') === 'Chỉ có 1 phần\n#tag', 'File không đánh dấu → lấy cả file');
  const ch = { gioDau: '19:30', gioCuoi: '21:00', buoc: 15, tz: '+07:00' };
  kiem(L.cacKhungGio(ch).join(',') === '19:30,19:45,20:00,20:15,20:30,20:45,21:00', 'Khung giờ 19:30→21:00 bước 15');
  kiem(L.sangUnix('2026-12-11', '19:30', '+07:00') === Date.UTC(2026, 11, 11, 12, 30) / 1000, 'Đổi giờ VN sang unix đúng');
  const lich = L.lapLich(Array.from({ length: 9 }, (_, i) => ({ stt: String(i) })), '2026-12-30', ch, 5);
  kiem(lich[0].gio === '20:45' && lich[1].gio === '21:00' && lich[2].gio === '19:30', 'Giờ xoay vòng khi hết khung');
  kiem(lich[2].ngay === '2027-01-01', 'Qua năm mới đúng ngày');
  kiem(L.kiemTraLich([{ stt: '1', ngay: '2020-01-01', gio: '19:30', unix: 100 }]).length === 1, 'Chặn lịch đã qua');
  kiem(L.kiemTraLich([{ stt: '1', ngay: 'a', unix: 2e9 }, { stt: '2', ngay: 'a', unix: 2e9 }], 2e9 - 86400).some(x => /trùng/.test(x)), 'Chặn trùng ngày');

  console.log('2) Đăng bình thường 3 bài');
  let mk = await taoMock(); let d = taoMoiTruong(3);
  const bd = ngayVN(2);
  let r = await chay(d, mk.port, ['xem-truoc', '--bat-dau', bd]);
  kiem(r.code === 0 && /CHƯA đăng gì/.test(r.out) && mk.st.calls.length === 0, 'Xem trước không gọi API');
  r = await chay(d, mk.port, ['dang', '--bat-dau', bd, '--chuyen-file']);
  kiem(r.code === 0, 'Chạy thành công');
  kiem(mk.st.finish.length === 3, 'Hẹn giờ đủ 3 bài');
  kiem(mk.st.finish.every(f => !/KHÔNG ĐƯỢC/.test(f.desc) && /duongdenbinhyen\.com/.test(f.desc)), 'Mô tả đúng phần Facebook, có link');
  const gios = mk.st.finish.map(f => new Date((f.t + 7 * 3600) * 1000).toISOString().slice(0, 16).replace('T', ' '));
  kiem(gios[0] === `${bd} 19:30` && gios[1].endsWith('19:45') && gios[2].endsWith('20:00'), 'Đúng ngày giờ: ' + gios.join(' | '));
  kiem(mk.st.thumbs.length === 3, 'Gắn đủ 3 ảnh bìa');
  kiem(fs.readdirSync(path.join(d, 'da-dang')).length === 9 && fs.readdirSync(path.join(d, 'hang-doi')).length === 0, 'Chuyển file sang da-dang');
  const tt = JSON.parse(fs.readFileSync(path.join(d, 'trang-thai-facebook.json')));
  kiem(tt.viTriGio === 3 && tt.ngayCuoi === L.congNgay(bd, 2), 'Ghi nhớ để nối tiếp');
  kiem(!/TESTTOKEN/.test(fs.readFileSync(path.join(d, 'nhat-ky.log'), 'utf8')), 'Nhật ký không lộ mã truy cập');

  console.log('3) Lần sau tự nối tiếp ngày + giờ');
  const q = path.join(d, 'hang-doi');
  for (const n of ['16', '17']) {
    fs.writeFileSync(path.join(q, `${n}-CKB${n} - x.mp4`), Buffer.alloc(150000, 7));
    fs.writeFileSync(path.join(q, `${n}-BKB${n} - x.txt`), `Bài ${n}\n#tag`);
    fs.writeFileSync(path.join(q, `${n}-PKB${n} - x.jpg`), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  }
  r = await chay(d, mk.port, ['dang', '--chuyen-file']);
  const g2 = mk.st.finish.slice(3).map(f => new Date((f.t + 7 * 3600) * 1000).toISOString().slice(0, 16).replace('T', ' '));
  kiem(r.code === 0 && g2[0] === `${L.congNgay(bd, 3)} 20:15` && g2[1] === `${L.congNgay(bd, 4)} 20:30`, 'Nối tiếp: ' + g2.join(' | '));
  mk.server.close();

  console.log('4) Mất mạng giữa chừng khi tải file → tự tải tiếp');
  mk = await taoMock({ loi: { uploadMot: true } }); d = taoMoiTruong(1);
  r = await chay(d, mk.port, ['dang', '--bat-dau', bd]);
  kiem(r.code === 0 && mk.st.finish.length === 1, 'Vẫn đăng được sau lỗi tải');
  mk.server.close();

  console.log('5) Facebook lỗi 500 lúc hẹn giờ → thử lại');
  mk = await taoMock({ loi: { finish500: true } }); d = taoMoiTruong(1);
  r = await chay(d, mk.port, ['dang', '--bat-dau', bd]);
  kiem(r.code === 0 && mk.st.finish.length === 1, 'Thử lại thành công, không đăng trùng');
  mk.server.close();

  console.log('6) Hẹn giờ xong nhưng mất kết nối → không đăng trùng');
  mk = await taoMock({ loi: { finishMatKetNoi: true } }); d = taoMoiTruong(1);
  r = await chay(d, mk.port, ['dang', '--bat-dau', bd]);
  kiem(mk.st.finish.length === 1, 'Chỉ 1 lần hẹn giờ');
  r = await chay(d, mk.port, ['dang', '--bat-dau', bd]);
  kiem(mk.st.finish.length === 1 && Object.keys(mk.st.videos).length === 1, 'Chạy lại không tạo bài mới');
  mk.server.close();

  console.log('7) Ảnh bìa lỗi / thiếu ảnh bìa → vẫn hẹn giờ, báo cảnh báo');
  mk = await taoMock({ loi: { thumb: true } }); d = taoMoiTruong(2, { thieuBia: ['14'] });
  r = await chay(d, mk.port, ['dang', '--bat-dau', bd]);
  kiem(mk.st.finish.length === 2 && /CẢNH BÁO ảnh bìa/.test(r.out) && /không có ảnh bìa P/.test(r.out), 'Có cảnh báo rõ ràng');
  mk.server.close();

  console.log('8) Mã sai / mã không phải của Trang → dừng, không đăng');
  mk = await taoMock(); d = taoMoiTruong(1);
  r = await chay(d, mk.port, ['dang', '--bat-dau', bd], { FB_PAGE_TOKEN: 'SAI' });
  kiem(r.code !== 0 && mk.st.finish.length === 0 && /Invalid OAuth/.test(r.out), 'Mã sai: dừng');
  mk.server.close();
  mk = await taoMock({ meId: '123' }); d = taoMoiTruong(1);
  r = await chay(d, mk.port, ['dang', '--bat-dau', bd]);
  kiem(r.code !== 0 && mk.st.finish.length === 0 && /KHÔNG phải mã của Trang/.test(r.out), 'Mã người dùng (không phải Trang): dừng');
  mk.server.close();

  console.log('9) Lịch sai → dừng trước khi đăng');
  mk = await taoMock(); d = taoMoiTruong(1);
  r = await chay(d, mk.port, ['dang', '--bat-dau', '2020-01-01']);
  kiem(r.code !== 0 && mk.st.calls.length === 0, 'Ngày đã qua: không gọi API');
  r = await chay(d, mk.port, ['dang']);
  kiem(r.code !== 0 && /cần --bat-dau/.test(r.out), 'Lần đầu thiếu --bat-dau: nhắc rõ');
  r = await chay(d, mk.port, ['dang', '--bat-dau', bd, '--gio', '18:00']);
  kiem(r.code !== 0 && /không nằm trong khung/.test(r.out), 'Giờ ngoài khung: dừng');
  mk.server.close();

  console.log('10) Chọn giờ bắt đầu');
  mk = await taoMock(); d = taoMoiTruong(2);
  r = await chay(d, mk.port, ['dang', '--bat-dau', bd, '--gio', '20:45']);
  const g3 = mk.st.finish.map(f => new Date((f.t + 7 * 3600) * 1000).toISOString().slice(11, 16));
  kiem(r.code === 0 && g3.join(',') === '20:45,21:00', 'Giờ: ' + g3.join(','));
  mk.server.close();

  console.log('11) Không chuyển file: chạy lại không đăng trùng');
  mk = await taoMock(); d = taoMoiTruong(2);
  r = await chay(d, mk.port, ['dang', '--bat-dau', bd]);
  r = await chay(d, mk.port, ['dang']);
  kiem(mk.st.finish.length === 2 && /bỏ qua 2 bài/.test(r.out) && /không có bài nào/.test(r.out), 'Lần 2 bỏ qua 2 bài đã đăng');
  mk.server.close();

  console.log('12) Cổng YouTube/TikTok chưa gắn → báo rõ, tat-ca vẫn chạy Facebook');
  mk = await taoMock(); d = taoMoiTruong(1);
  r = await chay(d, mk.port, ['youtube', 'xem-truoc', '--bat-dau', bd]);
  kiem(r.code !== 0 && /YouTube: CHƯA GẮN API/.test(r.out), 'YouTube chưa gắn: báo rõ');
  r = await chay(d, mk.port, ['tiktok', 'kiem-tra']);
  kiem(r.code !== 0 && /TikTok: CHƯA GẮN API/.test(r.out), 'TikTok chưa gắn: báo rõ');
  r = await chay(d, mk.port, ['tat-ca', 'dang', '--bat-dau', bd]);
  kiem(r.code === 0 && mk.st.finish.length === 1 && /youtube: bỏ qua/.test(r.out) && /tiktok: bỏ qua/.test(r.out), 'tat-ca: đăng Facebook, bỏ qua 2 cổng chưa gắn');
  mk.server.close();

  console.log('13) Hàm tách mô tả TikTok');
  kiem(L.layMoTaTiktok('===== FACEBOOK / YOUTUBE =====\nA 👉 duongdenbinhyen.com\n===== TIKTOK (không link) =====\nB\n#t') === 'B\n#t', 'Lấy đúng phần TIKTOK');
  kiem(!/duongdenbinhyen\.com/.test(L.layMoTaTiktok('A\n📖 Sách 👉 duongdenbinhyen.com\n#t')), 'Không có phần TIKTOK → tự bỏ link');
  kiem(L.layTieuDe('Rơi xuống đáy mới biết ai thật lòng…\n\nx') === 'Rơi xuống đáy mới biết ai thật lòng', 'Tiêu đề lấy dòng đầu, bỏ dấu …');

  console.log('14) Cổng YouTube (giả lập): tải riêng tư + hẹn công khai + ảnh bìa');
  const { taoMockYT } = require('./mock-youtube');
  const yt = await taoMockYT(); d = taoMoiTruong(2);
  const envYT = { YT_CLIENT_ID: 'id', YT_CLIENT_SECRET: 'sec', YT_REFRESH_TOKEN: 'RT', YT_OAUTH_BASE: `http://127.0.0.1:${yt.port}`, YT_API_BASE: `http://127.0.0.1:${yt.port}`, YT_DONG_NHAC: '🎵 Nhạc: test' };
  r = await chay(d, 1, ['youtube', 'dang', '--bat-dau', bd], envYT);
  kiem(r.code === 0 && yt.st.videos.length === 2 && yt.st.thumbs.length === 2, 'Tải 2 video + 2 ảnh bìa');
  const m0 = yt.st.meta[0];
  kiem(m0.status.privacyStatus === 'private' && m0.status.publishAt === new Date(L.sangUnix(bd, '19:30', '+07:00') * 1000).toISOString(), 'Hẹn công khai đúng giờ ' + m0.status.publishAt);
  kiem(/#shorts$/.test(m0.snippet.title) && /🎵 Nhạc: test/.test(m0.snippet.description) && !/KHÔNG ĐƯỢC/.test(m0.snippet.description), 'Tiêu đề #shorts, mô tả có dòng nhạc, không lấy phần TikTok');
  r = await chay(d, 1, ['youtube', 'dang'], envYT);
  kiem(yt.st.videos.length === 2, 'Chạy lại không tải trùng');
  r = await chay(d, 1, ['youtube', 'kiem-tra'], { ...envYT, YT_REFRESH_TOKEN: 'SAI' });
  kiem(r.code !== 0 && /invalid_grant/.test(r.out), 'Khóa YouTube sai: dừng, báo rõ');
  yt.server.close();

  console.log(`\nKẾT QUẢ: ${dat} đạt, ${truot} trượt`);
  process.exit(truot ? 1 : 0);
})();
