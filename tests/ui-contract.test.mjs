/**
 * Kiểm tra tĩnh: không có nút giả, không hard-code API key, có manifest + SW.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const webDir = path.resolve(import.meta.dirname, '..', 'web');

async function collect(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await collect(full));
    else out.push(full);
  }
  return out;
}

test('manifest hợp lệ và có icon bắt buộc', async () => {
  const manifest = JSON.parse(await readFile(path.join(webDir, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some(i => i.sizes === '192x192'));
  assert.ok(manifest.icons.some(i => i.sizes === '512x512'));
  assert.ok(manifest.icons.some(i => i.purpose === 'maskable'));
  assert.equal(manifest.lang, 'vi');
});

test('index.html có meta cần cho Add to Home Screen', async () => {
  const html = await readFile(path.join(webDir, 'index.html'), 'utf8');
  assert.match(html, /apple-mobile-web-app-capable/);
  assert.match(html, /apple-mobile-web-app-title/);
  assert.match(html, /apple-touch-icon/);
  assert.match(html, /manifest\.webmanifest/);
  assert.match(html, /viewport-fit=cover/);
});

test('service worker tồn tại và không cache API ngoài', async () => {
  const sw = await readFile(path.join(webDir, 'sw.js'), 'utf8');
  assert.match(sw, /addEventListener\('install'/);
  assert.match(sw, /url\.origin !== location\.origin/);
});

test('không có API key thật trong mã nguồn frontend', async () => {
  const files = await collect(path.join(webDir, 'js'));
  const suspicious = /(sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|sk-ant-[A-Za-z0-9_-]{20,})/;
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    assert.equal(suspicious.test(text), false, `nghi ngờ key trong ${file}`);
  }
});

test('mọi nút trên giao diện đều có handler thật', async () => {
  const files = await collect(path.join(webDir, 'js'));
  const sources = new Map();
  for (const file of files) sources.set(file, await readFile(file, 'utf8'));

  const allText = [...sources.values()].join('\n');
  const buttonAttrs = new Set();

  // Chỉ xét các thuộc tính data-* gắn trên <button> — đó mới là nút bấm được.
  for (const text of sources.values()) {
    for (const match of text.matchAll(/<button[^>]*?data-([a-z-]+)/g)) {
      buttonAttrs.add(match[1]);
    }
  }

  assert.ok(buttonAttrs.size > 10, 'phải tìm thấy các nút có data-*');

  for (const attr of buttonAttrs) {
    // Một nút chỉ "thật" khi thuộc tính của nó xuất hiện lại trong một selector,
    // ví dụ closest('[data-x]') hoặc $('[data-x]', root).
    const selector = new RegExp(`\\[data-${attr}[\\]=]`);
    assert.ok(selector.test(allText), `data-${attr} có nút nhưng không có selector/handler nào`);
  }
});

test('không có nút mang nhãn tính năng chưa làm trong Phase 1', async () => {
  const files = await collect(path.join(webDir, 'js'));
  const forbidden = [/data-action="vault"/, /data-action="clipboard-ai"/, /data-action="widget-builder"/];
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    for (const pattern of forbidden) {
      assert.equal(pattern.test(text), false, `${file} có nút cho tính năng chưa làm`);
    }
  }
});
