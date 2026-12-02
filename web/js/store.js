/**
 * Lưu trữ cục bộ (localStorage) cho Phase 1.
 *
 * Phase 1 cố tình không có tài khoản và không có server: mọi dữ liệu nằm trên
 * chính thiết bị của bạn. Nhờ vậy app chạy được khi mở file tĩnh, không cần
 * cấu hình API key, và dữ liệu không rời khỏi iPhone.
 * (Đồng bộ nhiều thiết bị là hạng mục của Phase 2.)
 */
import { DEMO_WORKFLOWS, DEMO_SHORTCUTS } from './data/demo.js';

/** structuredClone có từ Safari 15.4; máy cũ dùng bản sao qua JSON. */
const clone = (value) =>
  (typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)));

const StorageKey = 'smart-hub.phase1.v1';

export const uid = (prefix = 'id') =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function defaults() {
  return {
    version: 1,
    theme: 'dark',
    widgets: { weather: true, tasks: true, shortcuts: true, activity: true },
    tasks: [
      { id: 'task-1', title: 'Xem lịch trình hôm nay', done: false },
      { id: 'task-2', title: 'Duyệt lại 2 workflow trong thư viện', done: false },
      { id: 'task-3', title: 'Tạo Shortcut “Bắt đầu ngày mới” trên iPhone', done: true },
    ],
    shortcuts: clone(DEMO_SHORTCUTS),
    workflows: clone(DEMO_WORKFLOWS),
    activity: [
      { id: 'act-1', text: 'Đã nạp dữ liệu demo Phase 1', at: '2026-01-16T21:05:00.000Z', icon: 'sparkles' },
    ],
    settings: { weatherCity: 'Hà Nội', weatherLat: 21.0278, weatherLon: 105.8342 },
  };
}

let state = defaults();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(StorageKey);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    state = { ...defaults(), ...parsed };
    if (!Array.isArray(state.shortcuts)) state.shortcuts = [];
    if (!Array.isArray(state.workflows)) state.workflows = [];
    if (!Array.isArray(state.tasks)) state.tasks = [];
    if (!Array.isArray(state.activity)) state.activity = [];
  } catch (err) {
    console.warn('Không đọc được dữ liệu đã lưu, dùng dữ liệu mặc định.', err);
  }
}

function persist() {
  try {
    localStorage.setItem(StorageKey, JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn('Không ghi được localStorage.', err);
    return false;
  }
}

function emit() {
  for (const fn of listeners) fn(getState());
}

export function getState() {
  return state;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function commit(mutator) {
  mutator(state);
  persist();
  emit();
  return state;
}

/** Cập nhật một phần state ở cấp cao nhất. */
export function patch(partial) {
  return commit((s) => Object.assign(s, partial));
}

export function setTheme(theme) {
  return commit((s) => { s.theme = theme === 'light' ? 'light' : 'dark'; });
}

export function toggleWidget(key) {
  return commit((s) => { s.widgets[key] = !s.widgets[key]; });
}

/* ---------------------------------- Tasks ---------------------------------- */

export function addTask(title) {
  const text = String(title || '').trim();
  if (!text) return null;
  const task = { id: uid('task'), title: text, done: false };
  commit((s) => { s.tasks.unshift(task); });
  return task;
}

export function toggleTask(id) {
  return commit((s) => {
    const task = s.tasks.find(t => t.id === id);
    if (task) task.done = !task.done;
  });
}

export function removeTask(id) {
  return commit((s) => { s.tasks = s.tasks.filter(t => t.id !== id); });
}

/* -------------------------------- Shortcuts ------------------------------- */

export function addShortcut(input) {
  const shortcut = {
    id: uid('sc'),
    name: String(input.name || '').trim() || 'Shortcut chưa đặt tên',
    description: String(input.description || '').trim(),
    category: input.category || 'Custom',
    favorite: Boolean(input.favorite),
    shortcutName: String(input.shortcutName || input.name || '').trim(),
    runUrl: String(input.runUrl || '').trim(),
    createdAt: new Date().toISOString(),
  };
  commit((s) => { s.shortcuts.unshift(shortcut); });
  return shortcut;
}

export function updateShortcut(id, changes) {
  return commit((s) => {
    const item = s.shortcuts.find(x => x.id === id);
    if (item) Object.assign(item, changes);
  });
}

export function deleteShortcut(id) {
  return commit((s) => { s.shortcuts = s.shortcuts.filter(x => x.id !== id); });
}

export function toggleFavorite(id) {
  return commit((s) => {
    const item = s.shortcuts.find(x => x.id === id);
    if (item) item.favorite = !item.favorite;
  });
}

/** Ghi lại việc mở Shortcut để hiện trong "Hoạt động gần đây". */
export function logRun(shortcut) {
  return commit((s) => {
    s.activity.unshift({
      id: uid('act'),
      text: `Đã mở Shortcut “${shortcut.name}”`,
      at: new Date().toISOString(),
      icon: 'play',
    });
    s.activity = s.activity.slice(0, 30);
  });
}

/* -------------------------------- Workflows ------------------------------- */

export function addWorkflow(plan) {
  const workflow = {
    id: uid('wf'),
    title: plan.title || 'Workflow chưa đặt tên',
    description: (plan.prompt || '').trim(),
    prompt: plan.prompt || '',
    blocks: plan.blocks || [],
    confidence: plan.confidence ?? null,
    source: 'composer',
    createdAt: new Date().toISOString(),
  };
  commit((s) => {
    s.workflows.unshift(workflow);
    s.activity.unshift({
      id: uid('act'),
      text: `Đã lưu workflow “${workflow.title}”`,
      at: new Date().toISOString(),
      icon: 'sparkles',
    });
    s.activity = s.activity.slice(0, 30);
  });
  return workflow;
}

export function updateWorkflow(id, changes) {
  return commit((s) => {
    const item = s.workflows.find(x => x.id === id);
    if (item) Object.assign(item, changes);
  });
}

export function deleteWorkflow(id) {
  return commit((s) => { s.workflows = s.workflows.filter(x => x.id !== id); });
}

export function duplicateWorkflow(id) {
  const source = state.workflows.find(x => x.id === id);
  if (!source) return null;
  const copy = {
    ...structuredClone(source),
    id: uid('wf'),
    title: `${source.title} (bản sao)`,
    createdAt: new Date().toISOString(),
    source: 'copy',
  };
  commit((s) => { s.workflows.unshift(copy); });
  return copy;
}

/* ------------------------------ Dữ liệu / reset --------------------------- */

export function exportData() {
  return { exportedAt: new Date().toISOString(), app: 'iPhone Smart Hub', phase: 1, data: clone(state) };
}

export function importData(payload) {
  const data = payload?.data ?? payload;
  if (!data || typeof data !== 'object') throw new Error('Tệp không đúng định dạng.');
  if (!Array.isArray(data.shortcuts) || !Array.isArray(data.workflows)) {
    throw new Error('Tệp thiếu danh sách shortcuts / workflows.');
  }
  state = { ...defaults(), ...data };
  persist();
  emit();
  return state;
}

export function resetAll() {
  state = defaults();
  persist();
  emit();
  return state;
}

load();
