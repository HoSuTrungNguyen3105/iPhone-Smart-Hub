# Deploy lên Render (frontend + backend gộp 1 service)

App này deploy thành **1 Web Service duy nhất** trên Render: server Express vừa
chạy API vừa serve luôn bản build của frontend (thư mục `dist/`), dữ liệu lưu ở
MongoDB Atlas. Không cần deploy frontend/backend riêng.

## Cách 1 — Blueprint (khuyên dùng, nhanh nhất)

1. Vào [render.com](https://render.com) → **New** → **Blueprint**.
2. Chọn repo **iPhone-Smart-Hub** — Render tự đọc file `render.yaml` ở gốc repo.
3. Điền các biến môi trường được hỏi (những biến `sync: false`):
   - `MONGODB_URI`: copy từ file `.env` ở máy của anh (chuỗi kết nối Atlas).
   - `ADMIN_EMAIL` / `ADMIN_PASSWORD`: email + mật khẩu admin anh tự chọn.
   - `APP_SECRET` Render tự sinh, không cần điền.
4. Bấm **Apply** và chờ build xong (lần đầu vài phút).

## Cách 2 — Tạo tay Web Service (nếu không dùng Blueprint)

1. Render → **New** → **Web Service** → chọn repo **iPhone-Smart-Hub**.
2. Điền đúng các mục sau:
   - **Runtime:** Node, **Plan:** Free, **Region:** Singapore.
   - **Build Command:** `npm install && npm --prefix server install && npm run build`
   - **Start Command:** `NODE_ENV=production node server/src/index.js`
   - **Health Check Path:** `/api/health`
3. Thêm từng biến môi trường (Environment Variables) theo bảng dưới rồi Create.

| Biến | Giá trị |
| --- | --- |
| `NODE_ENV` | `production` |
| `APP_SECRET` | Chuỗi ngẫu nhiên dài ≥ 32 ký tự (giữ cố định, đừng đổi sau này) |
| `MONGODB_URI` | Chuỗi kết nối Atlas trong `.env` máy anh |
| `MONGODB_DB` | `iphone_smart_hub` |
| `ADMIN_EMAIL` | Email admin anh tự chọn |
| `ADMIN_PASSWORD` | Mật khẩu admin anh tự chọn |
| `SEED_DEMO_DATA` | `true` |
| `PORT` | **Không đặt** — Render tự cấp |

## Sau khi deploy xong

1. Mở `https://<tên-service>.onrender.com/api/health` — phải thấy dạng
   `{"status":true,"code":200,"msg":"success","data":{"ok":true,"storage":"mongodb",...}}`.
   Nếu `storage` là `"file"` nghĩa là `MONGODB_URI` chưa đúng/chưa được điền.
2. Mở trang chủ `https://<tên-service>.onrender.com` — đăng nhập bằng
   `ADMIN_EMAIL`/`ADMIN_PASSWORD` vừa đặt, hoặc đăng kí tài khoản mới thử.
3. Điền thêm biến `PUBLIC_URL` = chính URL onrender.com của service
   (vd `https://iphone-smart-hub.onrender.com`) rồi **Manual Deploy** lại 1 lần.
   Biến này chỉ dùng để hiển thị đúng link webhook, chưa có app vẫn chạy bình thường.

## Lưu ý

- **Free tier ngủ sau ~15 phút** không ai dùng; lần mở đầu sau khi ngủ sẽ chậm
  (vài chục giây) như các service Render khác của anh, các lần sau nhanh bình thường.
- **Dữ liệu nằm ở MongoDB Atlas** nên redeploy hay service ngủ đều **không mất dữ liệu**.
- Thư mục `server/data` trên Render chỉ là tạm thời (chứa secret dev tự sinh khi
  thiếu `APP_SECRET`) — đã đặt `APP_SECRET` thì không cần quan tâm.
- Bản deploy trên **Netlify** trước đây chỉ có frontend (Netlify không chạy được
  server Express thường trực). Từ nay dùng link Render làm link chính; có thể xoá
  site Netlify cũ để khỏi nhầm.
