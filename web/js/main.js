/**
 * iPhone Smart Hub — Phase 1
 * Điểm vào ứng dụng: router, header, tab bar và điều phối các view.
 */
import { getState, subscribe, setTheme, patch } from './store.js';
import { icon } from './lib/icons.js';
import { $, esc, toast } from './lib/ui.js';
import * as viewDashboard from './views/dashboard.js';
import * as viewComposer from './views/composer.js';
import * as viewShortcuts from './views/shortcuts.js';
import * as viewAutomation from './views/automation.js';
import * as viewSettings from './views/settings.js';
import * as viewProfile from './views/profile.js';

const ROUTES = [
  { id: 'home', path: '#/home', label: 'Tổng quan', short: 'Home', icon: 'home', view: viewDashboard, tab: true },
  { id: 'shortcuts', path: '#/shortcuts', label: 'Shortcut', short: 'Shortcuts', icon: 'bolt', view: viewShortcuts, tab: true },
  { id: 'composer', path: '#/ai', label: 'AI Composer', short: 'AI', icon: 'wand', view: viewComposer, tab: true, primary: true },
  { id: 'automation', path: '#/automation', label: 'Tự động hoá', short: 'Automation', icon: 'sliders', view: viewAutomation, tab: true },
  { id: 'profile', path: '#/profile', label: 'Hồ sơ', short: 'Profile', icon: 'user', view: viewProfile, tab: true },
  { id: 'settings', path: '#/settings', label: 'Cài đặt', icon: 'settings', view: viewSettings, tab: false },
];

const DEFAULT_ROUTE = 'home';

let current = null;
let cleanup = null;

function parseHash() {
  const raw = (location.hash || '').replace(/^#\/?/, '');
  const [name, param] = raw.split('/');
  return { name: name || DEFAULT_ROUTE, param: param ? decodeURIComponent(param) : null };
}

function routeById(id) {
  return ROUTES.find(r => r.id === id) || ROUTES[0];
}

/* --------------------------------- Header --------------------------------- */

function renderHeader() {
  const header = $('#app-header');
  const state = getState();
  const theme = state.theme === 'light' ? 'dark' : 'light';
  header.innerHTML = `
    <div class="brand">
      <span class="brand-mark">${icon('sparkles', 17)}</span>
      <span class="brand-text">
        <span class="brand-title">Smart Hub</span>
        <span class="brand-sub">Phase 1 · MVP</span>
      </span>
    </div>
    <span class="spacer"></span>
    <button class="icon-btn" data-action="theme" aria-label="Chuyển sang chế độ ${theme === 'dark' ? 'tối' : 'sáng'}">
      ${icon(state.theme === 'light' ? 'moon' : 'sun', 18)}
    </button>
    <a class="icon-btn" href="#/settings" aria-label="Cài đặt">${icon('settings', 18)}</a>
  `;

  header.querySelector('[data-action="theme"]').addEventListener('click', () => {
    const next = getState().theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    applyTheme();
    renderHeader();
    toast(next === 'light' ? 'Đã chuyển sang giao diện sáng' : 'Đã chuyển sang giao diện tối');
  });
}

function renderTabbar() {
  const bar = $('#tabbar');
  const active = current?.id;
  bar.innerHTML = ROUTES.filter(r => r.tab).map(r => `
    <a class="tab ${r.primary ? 'tab-primary' : ''}" href="${r.path}"
       ${active === r.id ? 'aria-current="page"' : ''} aria-label="${esc(r.label)}">
      ${icon(r.icon, 22)}
      <span>${esc(r.short)}</span>
    </a>`).join('');
}

function applyTheme() {
  const theme = getState().theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', theme);
  const color = theme === 'light' ? '#eef0f6' : '#07080c';
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute('content', color));
}

/* --------------------------------- Router --------------------------------- */

function renderRoute() {
  const { name, param } = parseHash();
  const route = routeById(name);
  const main = $('#main');

  cleanup?.();
  cleanup = null;
  current = { id: route.id, param };

  // Mỗi route nhận một container mới: listener của view cũ bị huỷ cùng phần tử.
  main.innerHTML = '';
  const container = document.createElement('div');
  container.className = 'view';
  main.append(container);

  const result = route.view.mount(container, {
    param,
    navigate: (hash) => { location.hash = hash; },
    state: getState(),
  });
  if (typeof result === 'function') cleanup = result;

  renderTabbar();
  renderHeader();
  document.title = `${route.label} · iPhone Smart Hub`;
  // Đưa tiêu điểm lên đầu trang cho trình đọc màn hình, không cuộn màn hình.
  window.scrollTo(0, 0);
}

/* --------------------------------- Khởi động -------------------------------- */

function applyBatteryFromUrl() {
  const params = new URLSearchParams(location.search);
  const raw = params.get('battery');
  if (!raw) return;
  const level = Number(raw);
  if (!Number.isFinite(level) || level < 0 || level > 100) return;
  patch({
    battery: { level: Math.round(level), at: new Date().toISOString(), source: 'shortcut' },
  });
  // Xoá tham số khỏi URL để lần tải sau không ghi đè dữ liệu mới.
  params.delete('battery');
  const qs = params.toString();
  history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
}

function bindScrollState() {
  const header = $('#app-header');
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 6);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Không đăng ký được service worker.', err);
    });
  });
}

function boot() {
  applyTheme();
  applyBatteryFromUrl();
  renderHeader();
  renderTabbar();
  bindScrollState();
  if (!location.hash) location.replace('#/home');
  window.addEventListener('hashchange', renderRoute);
  subscribe(() => { applyTheme(); });
  renderRoute();
  registerServiceWorker();
}

document.addEventListener('DOMContentLoaded', boot);
