/**
 * Kiểm thử bộ phân tích AI Action Composer (chạy bằng `npm test`).
 * Không cần thư viện ngoài: dùng node:test và node:assert có sẵn.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  compose, extractTime, extractBattery, extractCount, extractSites,
  toInstructions, buildRunUrl, normalize,
} from '../web/js/engine/composer.js';

const samples = [
  'Khi pin dưới 20%, nhắc tôi bật chế độ tiết kiệm pin.',
  'Mỗi sáng lúc 7h, tổng hợp lịch trình hôm nay.',
  'Khi tôi chuẩn bị đi ngủ, tổng kết công việc trong ngày.',
  'Tạo Shortcut mở 3 website tôi thường dùng.',
  'Khi tôi sao chép văn bản tiếng Anh, hỗ trợ dịch sang tiếng Việt.',
];

test('normalize bỏ dấu và viết thường', () => {
  assert.equal(normalize('Mỗi Sáng Lúc 7h'), 'moi sang luc 7h');
});

test('đọc giờ từ nhiều cách viết', () => {
  assert.equal(extractTime('lúc 7h').label, '07:00');
  assert.equal(extractTime('mỗi tối lúc 21:30').label, '21:30');
  assert.equal(extractTime('7 giờ sáng').label, '07:00');
  assert.equal(extractTime('mỗi sáng').label, '07:00');
  assert.equal(extractTime('không có giờ nào'), null);
});

test('đọc ngưỡng pin', () => {
  assert.equal(extractBattery('khi pin dưới 20%'), 20);
  assert.equal(extractBattery('pin yếu'), null);
  assert.equal(extractBattery('pin dưới 15%'), 15);
});

test('đọc số lượng và website', () => {
  assert.equal(extractCount('mở 3 website'), 3);
  assert.equal(extractCount('mở ba trang web'), 3);
  assert.deepEqual(extractSites('mở vnexpress.net và github.com'), ['vnexpress.net', 'github.com']);
});

test('câu lệnh pin tạo kích hoạt pin + bước tiết kiệm pin', () => {
  const plan = compose(samples[0]);
  assert.equal(plan.ok, true);
  assert.match(plan.title, /Pin dưới 20%/);
  const trigger = plan.blocks.find(b => b.kind === 'trigger');
  assert.match(trigger.title, /pin/i);
  assert.ok(plan.blocks.some(b => /tiết kiệm pin/i.test(b.title)));
  assert.ok(plan.blocks.every(b => b.kind !== 'trigger' || b.platform === 'shortcuts'));
  assert.ok(plan.confidence > 0.5);
});

test('câu lệnh buổi sáng tạo trigger theo giờ và bước AI', () => {
  const plan = compose(samples[1]);
  const trigger = plan.blocks.find(b => b.kind === 'trigger');
  assert.equal(trigger.title, 'Đến 07:00 hằng ngày');
  assert.ok(plan.blocks.some(b => b.platform === 'api'), 'phải có bước cần API/AI');
  assert.equal(plan.blocks.at(-1).kind, 'output');
});

test('câu lệnh trước khi ngủ dùng trigger Sleep', () => {
  const plan = compose(samples[2]);
  const trigger = plan.blocks.find(b => b.kind === 'trigger');
  assert.match(trigger.title, /Wind Down|Sleep/i);
});

test('câu lệnh mở website ghi nhận số lượng', () => {
  const plan = compose(samples[3]);
  assert.match(plan.title, /3 website/);
  assert.equal(plan.blocks.find(b => b.kind === 'trigger').assumed, true);
});

test('câu lệnh dịch có điều kiện ngôn ngữ và bước AI', () => {
  const plan = compose(samples[4]);
  assert.ok(plan.blocks.some(b => b.kind === 'condition'));
  assert.ok(plan.blocks.some(b => b.kind === 'ai'));
});

test('yêu cầu bất khả thi bị đánh dấu rõ ràng kèm phương án thay thế', () => {
  const plan = compose('Đọc toàn bộ thông báo của tôi và tự động trả lời tin nhắn.');
  const blocked = plan.blocks.filter(b => b.kind === 'unsupported');
  assert.equal(blocked.length >= 1, true);
  assert.ok(blocked.every(b => b.alternative && b.alternative.detail.length > 10));
  assert.ok(plan.notes.some(n => /Không khả thi/i.test(n)));
});

test('mọi block đều có nền tảng hợp lệ', () => {
  const allowed = new Set(['web', 'shortcuts', 'api', 'unsupported']);
  for (const prompt of samples) {
    for (const block of compose(prompt).blocks) {
      assert.ok(allowed.has(block.platform), `nền tảng lạ: ${block.platform}`);
      assert.ok(block.title.length > 3);
      assert.ok(block.detail.length > 10);
    }
  }
});

test('câu lệnh quá ngắn bị từ chối thay vì bịa workflow', () => {
  const plan = compose('abc');
  assert.equal(plan.ok, false);
  assert.equal(plan.blocks.length, 0);
  assert.ok(plan.message.length > 20);
});

test('kết quả lặp lại được (không phụ thuộc thời gian)', () => {
  const a = compose(samples[1]);
  const b = compose(samples[1]);
  assert.deepEqual(a.blocks.map(x => x.title), b.blocks.map(x => x.title));
  assert.equal(a.confidence, b.confidence);
});

test('hướng dẫn chứa đủ các bước và ghi chú giới hạn', () => {
  const text = toInstructions(compose(samples[1]));
  assert.match(text, /KÍCH HOẠT/);
  assert.match(text, /TỰ ĐỘNG CHẠY/);
  assert.match(text, /Độ tin cậy/);
});

test('buildRunUrl mã hoá tên Shortcut', () => {
  const url = buildRunUrl('Bắt đầu ngày mới');
  assert.equal(url, 'shortcuts://run-shortcut?name=B%E1%BA%AFt%20%C4%91%E1%BA%A7u%20ng%C3%A0y%20m%E1%BB%9Bi');
  assert.match(buildRunUrl('X', 'nội dung'), /&input=text&text=/);
  assert.equal(buildRunUrl(''), null);
});
