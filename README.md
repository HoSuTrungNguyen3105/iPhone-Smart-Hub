# iPhone Smart Hub — Phase 1 MVP

Web app mobile-first dành cho Safari trên iPhone, quản lý Shortcut và tạo bản xem trước workflow từ câu lệnh tự nhiên.

## Chạy nhanh

Yêu cầu: Node.js 18 trở lên. Không cần `npm install`, không cần build và không cần API key.

```bash
npm start
```

Mở `http://localhost:5173` trên máy tính. Để mở trên iPhone, điện thoại và máy tính cần cùng Wi-Fi; truy cập địa chỉ LAN mà lệnh trên in ra, ví dụ `http://192.168.1.20:5173`.

Có thể đổi cổng:

```bash
npm run dev -- --port 8080
```

## Kiểm thử

```bash
npm test
```

## Cài lên màn hình chính iPhone

1. Deploy ứng dụng lên một domain HTTPS.
2. Mở domain đó bằng **Safari** trên iPhone.
3. Chọn **Chia sẻ → Thêm vào màn hình chính → Thêm**.
4. Mở Smart Hub từ biểu tượng mới.

PWA/service worker cần HTTPS hoặc `localhost`. Truy cập qua địa chỉ LAN HTTP vẫn chạy giao diện, nhưng không có cache offline. Khi deploy tĩnh, hãy cấu hình máy chủ trả `web/index.html` cho đường dẫn ứng dụng; các đường dẫn tài nguyên nằm dưới `web/`.

## Deploy frontend

Có thể deploy nguyên thư mục `web/` lên bất kỳ dịch vụ static hosting nào hỗ trợ HTTPS (ví dụ GitHub Pages, Cloudflare Pages, Netlify hoặc máy chủ Nginx). Không cần lệnh build. Với deploy dưới thư mục con, giữ nguyên các đường dẫn tương đối trong `web/index.html` và `web/manifest.webmanifest`.

## Backend tuỳ chọn

Backend FastAPI chưa được nối vào UI Phase 1; các chức năng cốt lõi vẫn chạy nếu không cài backend. API skeleton có health check, proxy thời tiết, lưu JSON đơn giản và proxy AI.

```bash
python -m venv .venv
# macOS/Linux
source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r server/requirements.txt
cp server/.env.example server/.env
uvicorn server.app.main:app --host 0.0.0.0 --port 8000
```

Cấu hình biến môi trường trước khi chạy nếu cần AI thật: `AI_PROVIDER=openai|anthropic|gemini` và API key provider tương ứng. Key chỉ được đọc ở backend; không đặt key vào frontend. Tài liệu API: `/api/docs`; health check: `/api/health`.

## Tính năng Phase 1

- Dashboard có đồng hồ, ngày, việc hôm nay, widget bật/tắt, Shortcut yêu thích và hoạt động gần đây.
- AI Action Composer phân tích câu lệnh bằng bộ luật cục bộ, không gửi prompt ra ngoài; tạo workflow preview, cho phép sửa/xoá/thêm/đổi thứ tự block và lưu workflow.
- My Shortcuts: thêm, sửa, xoá, danh mục, yêu thích, tìm kiếm và hướng dẫn tạo Shortcut.
- Mở Shortcut đã tạo bằng URL scheme `shortcuts://run-shortcut?name=...`.
- Workflow library: xem, đổi tên, nhân bản, xoá, xuất JSON và sao chép hướng dẫn.
- Dark/light mode, dữ liệu demo, import/export JSON.
- Thời tiết qua Open-Meteo khi có mạng. Lỗi mạng hiển thị trạng thái lỗi, không thay bằng dữ liệu thời tiết bịa.
- PWA manifest và service worker để cache giao diện khi deploy HTTPS.

## Giới hạn và tính năng chưa làm

- “AI Composer” trong Phase 1 là bộ phân tích luật chạy trên thiết bị, **không phải AI API thật**. Backend có endpoint AI tuỳ chọn nhưng UI chưa gọi endpoint này.
- Weather gọi Open-Meteo bên ngoài và cần kết nối mạng.
- Chạy Shortcut chỉ hoạt động nếu đã tạo Shortcut cùng tên trong ứng dụng Apple Shortcuts. Web app không thể tự cài Shortcut hoặc xác nhận đã cài.
- Web app không đọc pin liên tục, không đọc toàn bộ thông báo, không bật/tắt Wi-Fi trực tiếp, không đọc clipboard nền và không chạy nền vô hạn.
- Dữ liệu người dùng lưu trong `localStorage` trên thiết bị/trình duyệt; không đồng bộ giữa thiết bị.
- Automation server/n8n, lịch sử thực thi, Clipboard AI, Secret Vault và Widget Builder nâng cao không nằm trong Phase 1.

## Cấu trúc dự án

```text
web/                 Frontend tĩnh (mở web/index.html qua HTTP server)
  css/               Giao diện mobile-first, dark/light
  icons/             Icon PWA và Apple touch icon
  js/engine/          Bộ phân tích ý định và tạo workflow preview
  js/views/           Dashboard, Composer, Shortcut, Automation, Settings, Profile
  js/store.js         Lưu dữ liệu localStorage
  manifest.webmanifest
  sw.js               Service worker
server/              FastAPI tuỳ chọn, chưa bắt buộc với Phase 1
scripts/             Static server LAN và script tạo ZIP
tests/                 Kiểm thử Node.js tích hợp sẵn
```

## Tạo lại gói ZIP

```bash
npm run zip
```

Script loại trừ `.git`, `node_modules`, `.env`, cache và build artifacts.
