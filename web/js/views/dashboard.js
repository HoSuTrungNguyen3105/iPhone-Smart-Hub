/**
 * Dashboard — màn hình tổng quan.
 * Widget: lời chào/đồng hồ, thời tiết, pin (nếu có), công việc, Shortcut yêu
 * thích, hoạt động gần đây. Widget bật/tắt được và lưu trên thiết bị.
 */
import { getState, toggleWidget, addTask, toggleTask, removeTask, logRun } from '../store.js';
import {
  icon, esc, $, $$, toast, greeting, fmtClockSeconds, fmtDateLong, fmtRelative,
  openSheet, platformBadge,
} from '../lib/ui.js';
import { getWeather, geolocate } from '../lib/weather.js';
import { buildRunUrl } from '../engine/composer.js';

let clockTimer = null;
let weatherToken = 0;
let boundRoot = null;

function batteryView(battery) {
  if (!battery || typeof battery.level !== 'number') {
    return `
      <div class="metric">
        <span class="k">Pin thiết bị</span>
        <span class="v">—</span>
        <span class="s">Chưa có dữ liệu</span>
      </div>
      <p class="hint" style="margin-top:6px">
        Web App không đọc được pin. Tạo Shortcut gửi <span class="mono">?battery=80</span> vào URL này để cập nhật.
      </p>`;
  }
  const level = battery.level;
  const tone = level <= 20 ? 'var(--danger)' : level <= 40 ? 'var(--warn)' : 'var(--ok)';
  return `
    <div class="metric">
      <span class="k">Pin thiết bị</span>
      <span class="v" style="color:${tone}">${level}%</span>
      <span class="s">Cập nhật ${esc(fmtRelative(battery.at))}${battery.source === 'shortcut' ? ' · từ Shortcut' : ''}</span>
    </div>
    <div class="confidence" style="margin-top:8px">
      <div class="bar"><div style="width:${level}%;background:${tone}"></div></div>
    </div>`;
}

function weatherSkeleton(label) {
  return `
    <div class="card" data-widget="weather">
      <div class="card-head">
        <span class="card-icon">${icon('cloud', 17)}</span>
        <h2 class="grow">Thời tiết</h2>
        <span class="pill tiny">${esc(label)}</span>
      </div>
      <p class="muted" style="font-size:13px">Đang tải dữ liệu thời tiết…</p>
    </div>`;
}

async function mountWeather() {
  const host = $('[data-widget="weather"]');
  if (!host) return;
  const token = ++weatherToken;
  const state = getState();
  const { weatherCity: label, weatherLat, weatherLon } = state.settings || {};

  const render = (weather, error) => {
    if (token !== weatherToken) return;
    if (error) {
      host.innerHTML = `
        <div class="card-head">
          <span class="card-icon">${icon('cloud', 17)}</span>
          <h2 class="grow">Thời tiết</h2>
          <span class="pill tiny">${esc(label)}</span>
        </div>
        <p class="muted" style="font-size:13.5px">Không lấy được dữ liệu thời tiết.</p>
        <p class="hint" style="margin-top:4px">${esc(error)}</p>
        <div class="row" style="margin-top:10px;gap:8px">
          <button class="btn btn-sm" data-weather-retry>${icon('refresh', 15)} Thử lại</button>
          <button class="btn btn-sm btn-ghost" data-weather-locate>${icon('globe', 15)} Dùng vị trí</button>
        </div>`;
      host.querySelector('[data-weather-retry]')?.addEventListener('click', () => {
        host.innerHTML = `<div class="card-head"><span class="card-icon">${icon('cloud', 17)}</span><h2>Thời tiết</h2></div><p class="muted tiny">Đang tải lại…</p>`;
        mountWeather();
      });
      host.querySelector('[data-weather-locate]')?.addEventListener('click', useLocation);
      return;
    }
    host.innerHTML = `
      <div class="card-head">
        <span class="card-icon">${icon(weather.iconName, 17)}</span>
        <h2 class="grow">Thời tiết</h2>
        <span class="pill tiny">${esc(weather.label)}</span>
      </div>
      <div class="row" style="align-items:flex-end;gap:12px">
        <div class="v" style="font-size:38px;font-weight:250;letter-spacing:-0.04em;line-height:1">${weather.temperature}°</div>
        <div class="grow">
          <div style="font-size:14px;font-weight:600">${esc(weather.text)}</div>
          <div class="tiny">Cảm giác như ${weather.feelsLike}° · Cao ${weather.high}° · Thấp ${weather.low}°</div>
        </div>
      </div>
      <div class="row" style="margin-top:10px;gap:14px">
        <span class="tiny">${icon('cloud', 12)} Độ ẩm ${weather.humidity}%</span>
        <span class="tiny">${icon('bolt', 12)} Gió ${weather.wind} km/h</span>
        <span class="tiny grow" style="text-align:right">${weather.cached ? 'đã lưu tạm' : 'vừa cập nhật'}</span>
      </div>
      <p class="hint" style="margin-top:8px">Nguồn: Open-Meteo · cập nhật ${esc(fmtRelative(weather.fetchedAt))}</p>`;
  };

  async function useLocation() {
    toast('Đang xin quyền vị trí…');
    try {
      const { lat, lon } = await geolocate();
      const weather = await getWeather({ lat, lon, label: 'Vị trí hiện tại' });
      render(weather);
    } catch (err) {
      toast('Không lấy được vị trí. Kiểm tra quyền Vị trí trong Safari.', 'err');
    }
  }

  try {
    const weather = await getWeather({ lat: weatherLat, lon: weatherLon, label });
    render(weather);
  } catch (err) {
    render(null, err.name === 'AbortError' ? 'Hết thời gian chờ (8 giây).' : 'Cần kết nối mạng. Widget hoạt động khi thiết bị online.');
  }
}

export function mount(root) {
  clearInterval(clockTimer);
  clockTimer = null;

  // Listener chỉ gắn một lần cho mỗi container do router tạo.
  if (boundRoot !== root) {
    boundRoot = root;
    root.addEventListener('click', (event) => onDashboardClick(event, root));
    root.addEventListener('submit', (event) => {
      if (!event.target.matches('[data-add-task]')) return;
      event.preventDefault();
      const input = event.target.querySelector('input[name="title"]');
      if (!input) return;
      if (!input.value.trim()) { toast('Hãy nhập nội dung công việc', 'err'); return; }
      addTask(input.value);
      toast('Đã thêm việc');
      mount(root);
    });
  }

  const state = getState();
  const favorites = state.shortcuts.filter(s => s.favorite).slice(0, 3);
  const openTasks = state.tasks.filter(t => !t.done).length;

  root.innerHTML = `
    <section class="hero">
      <div class="row" style="align-items:flex-start">
        <div class="grow">
          <div class="greeting">${esc(greeting())}</div>
          <h1>Smart Hub</h1>
          <div class="date" data-clock-date>${esc(fmtDateLong())}</div>
        </div>
        <span class="pill" style="gap:6px"><span class="dot"></span>Phase 1</span>
      </div>
      <div class="clock" data-clock>${esc(fmtClockSeconds())}</div>
      <div class="hero-meta">
        <span class="pill">${icon('list', 13)} ${openTasks} việc chưa xong</span>
        <span class="pill">${icon('bolt', 13)} ${state.shortcuts.length} Shortcut</span>
        <span class="pill">${icon('sparkles', 13)} ${state.workflows.length} workflow</span>
        ${state.battery ? `<span class="pill">${icon('battery', 13)} Pin ${state.battery.level}%</span>` : ''}
      </div>
    </section>

    <div class="section-title">Hành động nhanh</div>
    <div class="quick-grid">
      <a class="quick" href="#/ai">
        <span class="qi">${icon('wand', 17)}</span>
        <span><span class="qt">Tạo quy trình bằng AI</span><span class="qs">Nhập câu lệnh</span></span>
      </a>
      <a class="quick" href="#/shortcuts">
        <span class="qi">${icon('bolt', 17)}</span>
        <span><span class="qt">Mở Shortcut</span><span class="qs">Chạy trên iPhone</span></span>
      </a>
      <button class="quick" data-open="add-task">
        <span class="qi">${icon('plus', 17)}</span>
        <span><span class="qt">Thêm việc</span><span class="qs">Danh sách hôm nay</span></span>
      </button>
      <button class="quick" data-open="widgets">
        <span class="qi">${icon('sliders', 17)}</span>
        <span><span class="qt">Tuỳ chỉnh widget</span><span class="qs">Ẩn / hiện</span></span>
      </button>
    </div>

    <div id="dash-widgets" class="stack" style="margin-top:14px"></div>

    <div class="section-title">Thư viện workflow</div>
    <div class="stack" id="dash-workflows"></div>

    <div class="section-title">Về Phase 1</div>
    <div class="card">
      <p class="muted" style="font-size:13.5px;line-height:1.55">
        Smart Hub không thể tự cài Shortcut, không đọc pin hay thông báo khi chạy nền.
        Mọi bước trong workflow đều được gắn nhãn nền tảng thực thi để bạn biết phần nào
        do Web App làm và phần nào cần Apple Shortcuts.
      </p>
      <div class="row wrap" style="margin-top:10px;gap:6px">
        ${platformBadge('web')}${platformBadge('shortcuts')}${platformBadge('api')}${platformBadge('unsupported')}
      </div>
      <a class="btn btn-sm btn-ghost btn-block" href="#/profile" style="margin-top:12px">
        ${icon('info', 15)} Xem tính năng đã hoạt động / đang mock
      </a>
    </div>
  `;

  const widgetsHost = $('#dash-widgets', root);

  const widgets = [];
  if (state.battery) {
    widgets.push(`<div class="card tight"><div class="card-head" style="margin-bottom:6px">
        <span class="card-icon">${icon('battery', 17)}</span><h2 class="grow">Pin thiết bị</h2>
        <span class="pill tiny">từ Shortcut</span></div>${batteryView(state.battery)}</div>`);
  } else {
    widgets.push(`<div class="card tight">
      <div class="card-head" style="margin-bottom:6px">
        <span class="card-icon">${icon('battery', 17)}</span><h2 class="grow">Pin thiết bị</h2>
        <span class="pill tiny">chưa có dữ liệu</span></div>${batteryView(null)}</div>`);
  }
  if (state.widgets.weather) widgets.push(weatherSkeleton(state.settings?.weatherCity || 'Hà Nội'));

  if (state.widgets.tasks) {
    widgets.push(`
      <div class="card">
        <div class="card-head">
          <span class="card-icon">${icon('check', 17)}</span>
          <h2 class="grow">Việc hôm nay</h2>
          <span class="pill tiny">${openTasks}/${state.tasks.length}</span>
        </div>
        <div id="dash-tasks">
          ${state.tasks.length ? state.tasks.map(t => `
            <div class="task ${t.done ? 'done' : ''}" data-task="${esc(t.id)}">
              <button class="task-check" data-task-toggle="${esc(t.id)}" aria-label="${t.done ? 'Bỏ đánh dấu' : 'Đánh dấu xong'}" aria-pressed="${t.done}">${icon('check', 13)}</button>
              <div class="grow">
                <div class="task-title">${esc(t.title)}</div>
              </div>
              <button class="btn-icon" data-task-remove="${esc(t.id)}" aria-label="Xoá việc" style="width:30px;min-height:30px">${icon('trash', 14)}</button>
            </div>`).join('') : '<p class="muted tiny">Chưa có việc nào. Thêm việc đầu tiên bên dưới.</p>'}
        </div>
        <form class="input-line" data-add-task>
          <input class="input" name="title" placeholder="Thêm việc cần làm…" maxlength="90" autocomplete="off" aria-label="Tên việc mới" />
          <button class="btn btn-primary" style="min-width:46px;padding:0 12px" aria-label="Thêm việc">${icon('plus', 17)}</button>
        </form>
      </div>`);
  }

  if (state.widgets.shortcuts) {
    widgets.push(`
      <div class="card">
        <div class="card-head">
          <span class="card-icon">${icon('bolt', 17)}</span>
          <h2 class="grow">Shortcut yêu thích</h2>
          <a class="tiny" href="#/shortcuts" style="color:var(--accent)">Tất cả</a>
        </div>
        ${favorites.length ? `<div class="list">${favorites.map(s => `
          <div class="list-item">
            <span class="li-icon">${icon('bolt', 18)}</span>
            <div class="li-body">
              <div class="li-title">${esc(s.name)}</div>
              <div class="li-sub">${esc(s.category)}</div>
            </div>
            <button class="btn btn-sm" data-run="${esc(s.id)}" style="min-height:34px">${icon('play', 14)} Chạy</button>
          </div>`).join('')}</div>`
        : '<p class="muted tiny">Chưa đánh dấu Shortcut nào là yêu thích.</p>'}
        <a class="btn btn-sm btn-ghost btn-block" href="#/shortcuts" style="margin-top:10px">${icon('bolt', 15)} Quản lý Shortcut</a>
      </div>`);
  }

  if (state.widgets.activity) {
    widgets.push(`
      <div class="card">
        <div class="card-head">
          <span class="card-icon">${icon('clock', 17)}</span>
          <h2 class="grow">Hoạt động gần đây</h2>
        </div>
        ${state.activity.length ? `<div class="list">${state.activity.slice(0, 5).map(a => `
          <div class="list-item">
            <span class="li-icon">${icon(a.icon || 'bolt', 16)}</span>
            <div class="li-body">
              <div class="li-title" style="font-size:13.5px;font-weight:550">${esc(a.text)}</div>
              <div class="li-sub">${esc(fmtRelative(a.at))}</div>
            </div>
          </div>`).join('')}</div>` : '<p class="muted tiny">Chưa có hoạt động nào.</p>'}
      </div>`);
  }

  widgetsHost.innerHTML = widgets.join('');

  // Thư viện workflow
  $('#dash-workflows', root).innerHTML = state.workflows.slice(0, 3).map(wf => `
    <button class="wf-card" data-open-wf="${esc(wf.id)}" style="text-align:left;width:100%">
      <div class="wf-title">${icon('sparkles', 15)} <span class="grow">${esc(wf.title)}</span></div>
      <div class="wf-sub">${wf.blocks?.length || 0} bước · ${esc(fmtRelative(wf.createdAt))}</div>
      <div class="flow-dots">${(wf.blocks || []).slice(0, 8).map(b => `<i data-k="${esc(b.kind)}"></i>`).join('')}</div>
    </button>`).join('') || '<p class="muted tiny" style="padding:4px 2px">Chưa có workflow. Hãy tạo bằng AI Composer.</p>';

  if (state.widgets.weather) mountWeather();

  /* ------------------------------- Sự kiện ------------------------------- */

  clockTimer = setInterval(() => {
    const clockEl = $('[data-clock]', root);
    const dateEl = $('[data-clock-date]', root);
    if (clockEl) clockEl.textContent = fmtClockSeconds();
    if (dateEl) dateEl.textContent = fmtDateLong();
  }, 1000);

  return () => {
    clearInterval(clockTimer);
    clockTimer = null;
    weatherToken += 1;
    boundRoot = null;
  };
}

function onDashboardClick(event, root) {
  const toggle = event.target.closest('[data-task-toggle]');
  if (toggle) { toggleTask(toggle.dataset.taskToggle); mount(root); return; }

  const remove = event.target.closest('[data-task-remove]');
  if (remove) { removeTask(remove.dataset.taskRemove); mount(root); return; }

  const run = event.target.closest('[data-run]');
  if (run) {
    const shortcut = getState().shortcuts.find(s => s.id === run.dataset.run);
    if (!shortcut) return;
    const url = shortcut.runUrl?.trim() || buildRunUrl(shortcut.shortcutName || shortcut.name);
    logRun(shortcut);
    toast('Đang mở ứng dụng Shortcuts…');
    window.location.href = url;
    return;
  }

  const wf = event.target.closest('[data-open-wf]');
  if (wf) { location.hash = `#/automation/${encodeURIComponent(wf.dataset.openWf)}`; return; }

  if (event.target.closest('[data-open="add-task"]')) {
    $('input[name="title"]', root)?.focus();
    return;
  }
  if (event.target.closest('[data-open="widgets"]')) {
    openWidgetSheet(root);
  }
}

function openWidgetSheet(root) {
  const state = getState();
  const labels = {
    weather: ['Thời tiết', 'Open-Meteo, cần mạng'],
    tasks: ['Việc hôm nay', 'Danh sách lưu trên thiết bị'],
    shortcuts: ['Shortcut yêu thích', 'Mở nhanh từ dashboard'],
    activity: ['Hoạt động gần đây', 'Nhật ký thao tác cục bộ'],
  };
  openSheet({
    title: 'Tuỳ chỉnh widget',
    body: `
      <p class="muted" style="font-size:13px">Widget trong Web App không phải widget hệ thống iOS. Bạn chỉ có thể thêm Smart Hub ra màn hình chính, không thay widget native của Apple.</p>
      ${Object.entries(labels).map(([key, [name, note]]) => `
        <div class="switch">
          <div class="switch-text"><b>${esc(name)}</b><span>${esc(note)}</span></div>
          <button class="toggle" role="switch" aria-checked="${Boolean(state.widgets[key])}" data-widget-toggle="${key}" aria-label="${esc(name)}"></button>
        </div>`).join('')}
    `,
    actions: [{ label: 'Xong', variant: 'btn-primary' }],
    onMount: (scrim) => {
      $$('[data-widget-toggle]', scrim).forEach((btn) => {
        btn.addEventListener('click', () => {
          toggleWidget(btn.dataset.widgetToggle);
          const next = getState().widgets[btn.dataset.widgetToggle];
          btn.setAttribute('aria-checked', String(next));
          mount(root);
        });
      });
    },
  });
}
