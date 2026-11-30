# ĐĂNG TỰ ĐỘNG VIDEO PACOBOOKS

Chương trình tải video lên, gắn chú thích, gắn ảnh bìa và hẹn giờ đăng cho:

| Nền tảng | Trạng thái |
|---|---|
| **Facebook** (Trang Đường Đến Bình Yên) | Chạy được: đăng dạng Reels, hẹn giờ, gắn ảnh bìa |
| **YouTube** | Cổng để sẵn: điền khóa OAuth là dùng được (đã test bằng máy chủ giả lập) |
| **TikTok** | Cổng để sẵn: chỉ dùng được khi app TikTok đã được duyệt |

Cần **Node.js 18 trở lên**, không cần cài thêm thư viện. Nên chạy trên máy chủ Vultr, vì máy chủ ra Internet tự do.

---

## 0. TẢI LÊN VULTR BẰNG 1 LỆNH (từ máy Windows)

Làm một lần trên máy Windows:
1. Tải thư mục `dang-tu-dong` về máy, ví dụ vào `F:\3. DỰ ÁN VIDEO\dang-tu-dong`.
2. Sao chép `.env.example` thành `.env`, rồi dán mã Trang Facebook vào. File này chỉ nằm trên máy Ông và máy chủ.
3. Bấm đúp `tai-len-vultr.bat`. Lần đầu chương trình tự tạo `vultr.conf`; Ông mở file đó, kiểm tra HOST/USER (mặc định `root@pacoai.duongdenbinhyen.com`) rồi bấm lại.

Từ đó về sau chỉ cần **1 lệnh** (gõ trong PowerShell tại thư mục này):

| Muốn làm gì | Lệnh |
|---|---|
| Cập nhật chương trình lên máy chủ + kiểm tra mã | `.\tai-len-vultr.ps1` (hoặc bấm đúp `tai-len-vultr.bat`) |
| Tải video bài 13–17 lên + xem trước lịch | `.\tai-len-vultr.ps1 -Bai 13-17 -BatDau 2026-12-16` |
| Tải lên + **ĐĂNG THẬT** (hẹn giờ) | `.\tai-len-vultr.ps1 -Bai 13-17 -BatDau 2026-12-16 -Dang` |
| Lần sau, nối tiếp lịch cũ | `.\tai-len-vultr.ps1 -Bai 18-22 -Dang` |

- **Lấy video:** chương trình tự lấy đủ file C, B, P theo số bài trong thư mục `THU_MUC_VIDEO`, ghi trong `vultr.conf`. Mặc định là `TRIET-LY\1-DA-DUYET`.
- **Tùy chọn thêm:**
  - `-Gio 20:15`: chọn giờ đăng của bài đầu tiên.
  - `-NenTang tat-ca`: đăng lên mọi nền tảng đã gắn API.
- **Đăng nhập SSH:** lệnh dùng `ssh` và `scp` có sẵn trên Windows 10/11, và sẽ hỏi mật khẩu máy chủ nếu chưa cài khóa SSH.

---

## 1. Cài lần đầu (thủ công, nếu không dùng lệnh ở mục 0)

1. Chép cả thư mục `dang-tu-dong` lên máy chủ (WinSCP), ví dụ vào `/root/dang-tu-dong`.
2. Trong thư mục đó, sao chép `.env.example` thành `.env`, rồi điền:
   - `FB_PAGE_ID`: `514372868423725`
   - `FB_PAGE_TOKEN`: mã truy cập Trang "Đường Đến Bình Yên", lấy trong file *Quản lý tài khoản*.
3. Kiểm tra mã:
   ```
   node dang.js facebook kiem-tra
   ```
   Thấy dòng `Trang OK — Đường Đến Bình Yên` là được.

## 2. Mỗi đợt đăng

1. Chép các file của bài vào thư mục `hang-doi/`. Mỗi bài gồm 3 file, đúng cách đặt tên của dự án:
   - `13-CKB13 - roi-xuong-day.mp4`: video có nhạc (bắt buộc)
   - `13-BKB13 - roi-xuong-day.txt`: bài đăng (bắt buộc)
   - `13-PKB13 - roi-xuong-day.jpg`: ảnh bìa (nên có)
2. Xem trước lịch. Bước này chưa đăng gì:
   ```
   node dang.js facebook xem-truoc --bat-dau 2026-12-16
   ```
3. Đăng thật:
   ```
   node dang.js facebook dang --bat-dau 2026-12-16
   ```

**Cách xếp lịch:** mỗi ngày 1 bài. Giờ đăng trong khung 19:30 → 21:00, ngày sau lệch 15 phút so với ngày trước; hết khung thì quay lại 19:30.

**Nối tiếp tự động:** từ lần thứ hai có thể bỏ `--bat-dau`. Chương trình tự nối tiếp ngày và giờ sau lần đăng trước của từng nền tảng.

**Chọn giờ bài đầu tiên:** thêm `--gio 20:15`.

**Lấy chú thích:**
- Facebook và YouTube lấy phần `===== FACEBOOK / YOUTUBE =====` của file B (có link).
- TikTok lấy phần `===== TIKTOK (không link) =====`.

**Đăng mọi nền tảng đã gắn API:** `node dang.js tat-ca dang --bat-dau 2026-12-16`. Nền tảng nào chưa gắn API thì tự bỏ qua.

## 3. An toàn và chạy lại

- **Không đăng trùng:** trạng thái từng bài lưu trong `trang-thai-<nền tảng>.json`. Chạy lại lệnh thì bài đã xong được bỏ qua, bài đang dở làm tiếp từ bước dở.
- **Kiểm tra trước khi đăng:** mã sai, mã không phải của Trang, ngày giờ đã qua hoặc trùng ngày thì chương trình **dừng trước khi đăng**.
- **Mất mạng, Facebook lỗi tạm thời:** chương trình tự thử lại.
- **Ảnh bìa lỗi:** bài vẫn được hẹn giờ, nhật ký ghi CẢNH BÁO để gắn tay.
- **Nhật ký:** mọi việc ghi vào `nhat-ky.log`. Nhật ký không ghi mã truy cập.
- **Không đưa lên GitHub:** `.env`, `hang-doi/`, `trang-thai-*.json`, `nhat-ky.log` (đã chặn trong `.gitignore`).

## 4. Giới hạn của Facebook

- Tối đa 30 Reels đăng qua API trong 24 giờ.
- Video 9:16, dài 3–90 giây.
- Hẹn giờ trong khoảng 20 phút đến 75 ngày tới.
- Các bước API **không làm được** (đăng xong vào Business Suite chỉnh tay nếu cần):
  - Cho vào danh sách phát "Podcast Đường Đến Bình Yên".
  - Tắt phụ đề tự động.

## 5. YouTube (cổng để sẵn)

1. Vào Google Cloud Console, tạo dự án, bật **YouTube Data API v3**, tạo OAuth Client loại *Desktop app*.
2. Lấy refresh token có quyền `youtube.upload` và `youtube` cho tài khoản giữ kênh.
3. Điền `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REFRESH_TOKEN` vào `.env`, rồi chạy `node dang.js youtube kiem-tra`.

**Cách chương trình đăng:** tải video ở chế độ riêng tư và hẹn giờ công khai đúng giờ. Tiêu đề là dòng đầu bài đăng kèm `#shorts`. Mô tả lấy phần Facebook/YouTube kèm dòng nhạc. Ảnh bìa là file P.

**Giới hạn:**
- Hạn mức API mặc định khoảng 6 video mỗi ngày.
- Phụ đề tự động vẫn phải xóa tay.
- Lần chạy thật đầu tiên thành công thì đổi `daSanSang: true` trong `nen-tang/youtube.js`.

## 6. TikTok (cổng để sẵn)

Trước khi dùng cần đủ 2 điều kiện:
- App TikTok có quyền `video.publish` và **đã được TikTok duyệt**. Nếu chưa duyệt, video chỉ đăng được ở chế độ riêng tư.
- Điền `TT_CLIENT_KEY`, `TT_CLIENT_SECRET`, `TT_REFRESH_TOKEN` vào `.env`.

**API TikTok không hẹn giờ.** Lệnh `dang` chỉ đăng bài đã đến giờ, bài chưa đến giờ được để lại. Vì vậy phải cài lịch tự chạy (cron) trên máy chủ, ví dụ cứ 15 phút chạy một lần:
```
*/15 * * * * cd /root/dang-tu-dong && node dang.js tiktok dang >> cron.log 2>&1
```

## 7. Kiểm thử

```
node test/chay-test.js
```
Lệnh này chạy 41 bài kiểm tra bằng máy chủ giả lập, không đụng tới Facebook thật.

## Cấu trúc

```
dang-tu-dong/
├── dang.js            # lệnh chính
├── lib.js             # phần chung: hàng đợi, lịch, trạng thái, thử lại
├── nen-tang/
│   ├── facebook.js    # Reels Graph API (chạy được)
│   ├── youtube.js     # YouTube Data API v3 (cổng để sẵn)
│   └── tiktok.js      # TikTok Content Posting API (cổng để sẵn)
├── tai-len-vultr.ps1  # 1 lệnh: chép lên Vultr + tải video + đăng
├── tai-len-vultr.bat  # bấm đúp để chạy file trên
├── vultr.conf.example # mẫu thông tin máy chủ
├── test/              # máy chủ giả lập + bài kiểm tra
├── .env.example       # mẫu cấu hình
└── README.md
```
