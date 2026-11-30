<#
  TẢI LÊN VULTR BẰNG 1 LỆNH (chạy trên máy Windows của Ông Paco)
  Cách dùng (bấm đúp tai-len-vultr.bat, hoặc gõ trong PowerShell):
    .\tai-len-vultr.ps1                                   -> cập nhật chương trình lên máy chủ + kiểm tra mã Facebook
    .\tai-len-vultr.ps1 -Bai 13-17                        -> + tải video bài 13..17 lên hàng đợi + xem trước lịch
    .\tai-len-vultr.ps1 -Bai 13-17 -BatDau 2026-12-16 -Dang   -> + ĐĂNG THẬT (hẹn giờ)
  Tùy chọn khác: -NenTang facebook|youtube|tiktok|tat-ca  (mặc định facebook), -Gio 20:15
  Cần: OpenSSH Client của Windows (có sẵn trên Windows 10/11) và đăng nhập SSH vào máy chủ được (mật khẩu hoặc khóa).
#>
param(
  [string]$Bai = "",
  [string]$BatDau = "",
  [string]$Gio = "",
  [string]$NenTang = "facebook",
  [switch]$Dang
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$goc = $PSScriptRoot

function Bao($m) { Write-Host $m -ForegroundColor Cyan }
function Loi($m) { Write-Host "LỖI: $m" -ForegroundColor Red; exit 1 }

# --- 1. Đọc cấu hình máy chủ ---
$confFile = Join-Path $goc 'vultr.conf'
if (-not (Test-Path $confFile)) {
  Copy-Item (Join-Path $goc 'vultr.conf.example') $confFile
  Loi "Chưa có vultr.conf — đã tạo sẵn từ mẫu. Mở file vultr.conf, kiểm tra HOST/USER rồi chạy lại."
}
$conf = @{}
foreach ($dong in Get-Content $confFile -Encoding UTF8) {
  if ($dong -match '^\s*([A-Z_]+)\s*=\s*(.*?)\s*$') { $conf[$Matches[1]] = $Matches[2] }
}
foreach ($k in 'HOST', 'USER', 'DIR') { if (-not $conf[$k]) { Loi "vultr.conf thiếu $k" } }
$port = if ($conf['PORT']) { $conf['PORT'] } else { '22' }
$dich = "$($conf['USER'])@$($conf['HOST'])"
$dir = $conf['DIR']
if ($dir -notmatch '^/[A-Za-z0-9_./-]+$') { Loi "DIR phải là đường dẫn Linux không dấu, không khoảng trắng (vd /root/dang-tu-dong)" }
if ($NenTang -notin 'facebook', 'youtube', 'tiktok', 'tat-ca') { Loi "NenTang không hợp lệ: $NenTang" }
if ($BatDau -and $BatDau -notmatch '^\d{4}-\d{2}-\d{2}$') { Loi "BatDau phải dạng YYYY-MM-DD" }
if ($Gio -and $Gio -notmatch '^\d{2}:\d{2}$') { Loi "Gio phải dạng HH:MM" }

# --- 2. Kiểm tra công cụ ---
foreach ($c in 'ssh', 'scp') {
  if (-not (Get-Command $c -ErrorAction SilentlyContinue)) { Loi "Chưa có $c. Vào Settings > Apps > Optional features > Add 'OpenSSH Client' rồi chạy lại." }
}
$sshOpt = @('-p', $port, '-o', 'ConnectTimeout=20', '-o', 'StrictHostKeyChecking=accept-new')
$scpOpt = @('-P', $port, '-o', 'ConnectTimeout=20', '-o', 'StrictHostKeyChecking=accept-new')
function ChayXa([string]$lenh) {
  & ssh @sshOpt $dich $lenh
  if ($LASTEXITCODE -ne 0) { throw "Lệnh trên máy chủ lỗi (mã $LASTEXITCODE): $lenh" }
}
function ChepLen([string[]]$tep, [string]$thuMucXa) {
  & scp @scpOpt @tep "${dich}:$thuMucXa/"
  if ($LASTEXITCODE -ne 0) { throw "Chép file lên máy chủ lỗi" }
}

try {
  # --- 3. Chuẩn bị thư mục + kiểm tra Node trên máy chủ ---
  Bao "Kết nối $dich ..."
  $v = & ssh @sshOpt $dich "mkdir -p '$dir/nen-tang' '$dir/hang-doi' && node -v"
  if ($LASTEXITCODE -ne 0) { throw "Không kết nối được máy chủ hoặc máy chủ chưa có Node.js" }
  if (-not ("$v" -match 'v(\d+)\.') -or [int]$Matches[1] -lt 18) { throw "Node.js trên máy chủ cần bản 18 trở lên (đang: $v)" }
  Bao "Máy chủ OK, Node $v"

  # --- 4. Chép chương trình ---
  Bao "Cập nhật chương trình ..."
  ChepLen @((Join-Path $goc 'dang.js'), (Join-Path $goc 'lib.js'), (Join-Path $goc 'README.md'), (Join-Path $goc '.env.example')) $dir
  ChepLen @(Get-ChildItem (Join-Path $goc 'nen-tang') -Filter *.js | ForEach-Object FullName) "$dir/nen-tang"
  $envLocal = Join-Path $goc '.env'
  if (Test-Path $envLocal) {
    ChepLen @($envLocal) $dir
    ChayXa "chmod 600 '$dir/.env'"
    Bao "Đã chép .env (mã truy cập) lên máy chủ, chỉ chủ máy chủ đọc được."
  } else {
    ChayXa "test -f '$dir/.env' || { echo 'Máy chủ chưa có .env: tạo file .env cạnh tai-len-vultr.ps1 (từ .env.example) rồi chạy lại'; exit 5; }"
  }

  # --- 5. Tải video theo số bài ---
  if ($Bai) {
    $thuMuc = $conf['THU_MUC_VIDEO']
    if (-not (Test-Path -LiteralPath $thuMuc)) { Loi "Không thấy thư mục video: $thuMuc" }
    $so = @()
    foreach ($phan in $Bai -split ',') {
      if ($phan -match '^\s*(\d+)\s*-\s*(\d+)\s*$') { $so += [int]$Matches[1]..[int]$Matches[2] }
      elseif ($phan -match '^\s*(\d+)\s*$') { $so += [int]$Matches[1] }
      else { Loi "Bai sai dạng: $Bai (vd 13-17 hoặc 13,15)" }
    }
    $tep = @()
    foreach ($n in $so) {
      $nn = '{0:D2}' -f $n
      $f = Get-ChildItem -LiteralPath $thuMuc -File | Where-Object { $_.Name -match "^$nn-[CBP]KB$nn\b.*\.(mp4|txt|jpe?g|png)$" }
      if (-not ($f | Where-Object { $_.Name -match "^$nn-CKB" })) { Loi "Bài ${nn}: không thấy video C trong $thuMuc" }
      if (-not ($f | Where-Object { $_.Name -match "^$nn-BKB" })) { Loi "Bài ${nn}: không thấy bài đăng B trong $thuMuc" }
      if (-not ($f | Where-Object { $_.Name -match "^$nn-PKB" })) { Write-Host "Cảnh báo: bài $nn không có ảnh bìa P" -ForegroundColor Yellow }
      $tep += $f.FullName
    }
    Bao "Tải $($tep.Count) file của $($so.Count) bài lên hàng đợi ..."
    ChepLen $tep "$dir/hang-doi"
  }

  # --- 6. Kiểm tra + xem trước / đăng ---
  $them = @()
  if ($BatDau) { $them += "--bat-dau $BatDau" }
  if ($Gio) { $them += "--gio $Gio" }
  $them = $them -join ' '
  Bao "Kiểm tra mã truy cập ..."
  ChayXa "cd '$dir' && node dang.js $NenTang kiem-tra"
  if ($Bai -or $Dang) {
    Bao "Xem trước lịch ..."
    ChayXa "cd '$dir' && node dang.js $NenTang xem-truoc $them"
  }
  if ($Dang) {
    Bao "ĐĂNG THẬT ..."
    ChayXa "cd '$dir' && node dang.js $NenTang dang $them"
  }
  Write-Host "XONG." -ForegroundColor Green
} catch {
  Loi $_.Exception.Message
}
