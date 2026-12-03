# iPhone Smart Hub

AI Personal Control Center — quản lý phím tắt, workflow, ghi chú và AI provider cho iPhone. Frontend React + Vite ở thư mục gốc, backend Express + MongoDB ở `server/`.

## Yêu cầu

- Node.js >= 20

## Cấu hình .env

Copy `.env.example` thành `.env` ở thư mục gốc của repo rồi điền giá trị thật (file `.env` không được commit):

```bash
cp .env.example .env
```

Quan trọng nhất: `MONGODB_URI` (chuỗi kết nối MongoDB), `ADMIN_EMAIL` / `ADMIN_PASSWORD` (tài khoản admin), `APP_SECRET` (bắt buộc khi chạy production). Không có `MONGODB_URI` thì server tự dùng file storage ở máy local để dev.

## Cài đặt (1 lần)

```bash
npm run setup
```

Lệnh này cài dependencies cho cả client (thư mục gốc) và server (`server/`).

## Chạy dev — cả backend + frontend bằng 1 lệnh

```bash
npm run dev:all
```

- Frontend: http://localhost:5173 (Vite tự proxy `/api` sang server)
- API: http://localhost:8787
- Log hiện chung 1 cửa sổ, 2 màu: `server` (cyan) và `client` (magenta). Bấm `Ctrl+C` để tắt cả hai.

## Chạy production — 1 lệnh

```bash
npm start
```

Lệnh này build client rồi khởi động server; server serve luôn cả web + API cùng 1 địa chỉ: http://localhost:8787

## Chạy riêng từng bên

```bash
npm run dev          # chỉ frontend (:5173)
npm run dev:server   # chỉ backend (:8787)
```

## Test server

```bash
cd server
npm test
```
