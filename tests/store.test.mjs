/**
 * Kiểm thử lớp lưu trữ. Node không có localStorage nên ta cấy một bản giả tối thiểu.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

class MemoryStorage {
  #map = new Map();
  get length() { return this.#map.size; }
  getItem(key) { return this.#map.has(key) ? this.#map.get(key) : null; }
  setItem(key, value) { this.#map.set(key, String(value)); }
  removeItem(key) { this.#map.delete(key); }
  clear() { this.#map.clear(); }
  key(index) { return [...this.#map.keys()][index] ?? null; }
}

globalThis.localStorage = new MemoryStorage();
globalThis.sessionStorage = new MemoryStorage();

const store = await import('../web/js/store.js');

test('khởi tạo có dữ liệu demo', () => {
  const state = store.getState();
  assert.ok(state.shortcuts.length >= 3);
  assert.ok(state.workflows.length >= 3);
  assert.ok(Array.isArray(state.tasks));
  assert.equal(state.theme, 'dark');
});

test('thêm và xoá Shortcut', () => {
  const before = store.getState().shortcuts.length;
  const created = store.addShortcut({ name: 'Test Shortcut', category: 'AI Tools' });
  assert.equal(store.getState().shortcuts.length, before + 1);
  assert.equal(store.getState().shortcuts[0].id, created.id);
  store.deleteShortcut(created.id);
  assert.equal(store.getState().shortcuts.length, before);
});

test('sửa, yêu thích Shortcut', () => {
  const target = store.getState().shortcuts[0];
  store.updateShortcut(target.id, { name: 'Đổi tên' });
  assert.equal(store.getState().shortcuts[0].name, 'Đổi tên');
  const favBefore = store.getState().shortcuts[0].favorite;
  store.toggleFavorite(target.id);
  assert.equal(store.getState().shortcuts[0].favorite, !favBefore);
});

test('lưu workflow kèm nhật ký hoạt động', () => {
  const before = store.getState().workflows.length;
  const wf = store.addWorkflow({
    title: 'Workflow thử',
    prompt: 'câu lệnh',
    blocks: [{ kind: 'trigger', title: 'A', detail: 'B', platform: 'shortcuts' }],
    confidence: 0.8,
  });
  assert.equal(store.getState().workflows.length, before + 1);
  assert.equal(store.getState().workflows[0].id, wf.id);
  assert.ok(store.getState().activity[0].text.includes('Workflow thử'));
});

test('nhân bản workflow tạo id mới', () => {
  const source = store.getState().workflows[0];
  const copy = store.duplicateWorkflow(source.id);
  assert.notEqual(copy.id, source.id);
  assert.match(copy.title, /bản sao/);
});

test('xuất rồi nhập lại dữ liệu giữ nguyên số lượng', () => {
  const snapshot = store.exportData();
  const countBefore = store.getState().workflows.length;
  store.resetAll();
  store.importData(snapshot);
  assert.equal(store.getState().workflows.length, countBefore);
});

test('nhập tệp sai định dạng bị từ chối', () => {
  assert.throws(() => store.importData({ foo: 'bar' }), /định dạng|xấu|thiếu/i);
});

test('dữ liệu được ghi vào localStorage', () => {
  store.addShortcut({ name: 'Kiểm tra lưu' });
  const raw = globalThis.localStorage.getItem('smart-hub.phase1.v1');
  assert.ok(raw && raw.includes('Kiểm tra lưu'));
});
