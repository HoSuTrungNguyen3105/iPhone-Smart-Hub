#!/usr/bin/env node
/**
 * Static server tối giản để mở Smart Hub trên iPhone trong cùng mạng LAN.
 * Không phụ thuộc gói ngoài — chỉ dùng module chuẩn của Node.
 *
 *   npm start                 # cổng 5173, mở cho cả LAN
 *   npm run dev -- --port 8080
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { networkInterfaces } from 'node:os';

const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  if (index !== -1 && args[index + 1]) return args[index + 1];
  const inline = args.find((a) => a.startsWith(`--${name}=`));
  return inline ? inline.split('=')[1] : fallback;
};

const PORT = Number(getArg('port', process.env.PORT || 5173));
const HOST = getArg('host', process.env.HOST || '0.0.0.0');
const ROOT = resolve(process.cwd(), getArg('dir', 'web'));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const target = normalize(join(ROOT, decoded));
  // Chặn path traversal: mọi tệp phải nằm trong ROOT.
  if (target !== ROOT && !target.startsWith(ROOT + sep)) return null;
  return target;
}

function log(req, status, extra = '') {
  const time = new Date().toLocaleTimeString('vi-VN');
  console.log(`[${time}] ${status} ${req.method} ${req.url}${extra}`);
}

const server = createServer(async (req, res) => {
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end('Method Not Allowed');
    log(req, 405);
    return;
  }

  let target = safePath(req.url || '/');
  if (!target) {
    res.writeHead(403);
    res.end('Forbidden');
    log(req, 403);
    return;
  }

  try {
    if (existsSync(target) && statSync(target).isDirectory()) {
      const index = join(target, 'index.html');
      if (existsSync(index)) target = index;
      else {
        const entries = await readdir(target);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<h1>Thư mục ${target}</h1><ul>${entries.map((e) => `<li><a href="${e}">${e}</a></li>`).join('')}</ul>`);
        return;
      }
    }

    if (!existsSync(target)) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>404 — Không tìm thấy tệp</h1><p>Kiểm tra lại đường dẫn hoặc chạy lệnh từ thư mục gốc dự án.</p>');
      log(req, 404);
      return;
    }

    const type = MIME[extname(target).toLowerCase()] || 'application/octet-stream';
    const headers = {
      'Content-Type': type,
      'Cache-Control': 'no-cache',
      // Service worker cần scope gốc; không chặn gì thêm.
      'Service-Worker-Allowed': '/',
      'X-Content-Type-Options': 'nosniff',
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(target).pipe(res);
    log(req, 200, ` (${type.split(';')[0]})`);
  } catch (error) {
    res.writeHead(500);
    res.end(`Lỗi máy chủ: ${error.message}`);
    log(req, 500);
  }
});

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) out.push({ name, address: net.address });
    }
  }
  return out;
}

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  iPhone Smart Hub — Phase 1');
  console.log('  ----------------------------------------');
  console.log(`  Máy tính : http://localhost:${PORT}`);
  for (const { name, address } of lanAddresses()) {
    console.log(`  iPhone   : http://${address}:${PORT}   (${name})`);
  }
  console.log('');
  console.log('  Mở bằng Safari trên iPhone (cùng Wi-Fi), sau đó:');
  console.log('  Chia sẻ → Thêm vào màn hình chính.');
  console.log('');
  console.log('  Lưu ý: iOS chỉ cho dùng service worker (PWA offline) trên HTTPS');
  console.log('  hoặc localhost. Trong LAN, giao diện vẫn chạy đầy đủ nhưng');
  console.log('  không cache offline. Dùng Cloudflare Tunnel/ngrok nếu cần HTTPS.');
  console.log('');
  console.log('  Nhấn Ctrl+C để dừng.');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log('\nĐã dừng server.');
    server.close(() => process.exit(0));
  });
}
