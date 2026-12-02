/**
 * Cài đặt: giao diện, widget, vị trí thời tiết, dữ liệu, thông tin nền tảng.
 */
import { getState, patch, setTheme as setThemeStore, toggleWidget, resetAll, exportData, importData } from '../store.js';
import { icon, esc, $, $$, toast, openSheet, confirmSheet, downloadFile } from '../lib/ui.js';

let rootEl = null;

export function mount(root) {
  rootEl = root;
  render();
  return () => { rootEl = null; };
}

function render() {
  const state = getState();
  rootEl.innerHTML = `
    <header class="page-head">
      <div class="grow">
        <h1 class="page-title">Cài đặt</h1>
        <p class="page-sub">Mọi thứ lưu trên thiết bị này. Phase 1 không có tài khoản, không có server.</p>
      </div>
    </header>

    <div class="section-title">Giao diện</div>
    <div class="card">
      <div class="field">
        <span class="label">Chế độ màu</span>
        <div class="segment" role="tablist" aria-label="Chế độ màu">
          <button role="tab" aria-selected="${state.theme !== 'light'}" data-theme="dark">${icon('moon', 15)} Tối</button>
          <button role="tab" aria-selected="${state.theme === 'light'}" data-theme="light">${icon('sun', 15)} Sáng</button>
        </div>
      </div>
    </div>

    <div class="section-title">Widget trên Dashboard</div>
    <div class="card">
      ${Object.entries({
        weather: ['Thời tiết', 'Open-Meteo · cần mạng'],
        tasks: ['Việc hôm nay', 'Danh sách cục bộ'],
        shortcuts: ['Shortcut yêu thích', 'Chạy từ Dashboard'],
        activity: ['Hoạt động gần đây', 'Nhật ký thao tác'],
      }).map(([key, [label, note]]) => `
        <div class="switch">
          <div class="switch-text"><b>${esc(label)}</b><span>${esc(note)}</span></div>
          <button class="toggle" role="switch" aria-checked="${Boolean(state.widgets[key])}" data-widget="${key}" aria-label="${esc(label)}"></button>
        </div>`).join('')}
    </div>

    <div class="section-title">Thời tiết</div>
    <div class="card">
      <div class="field">
        <label for="city">Thành phố</label>
        <input id="city" class="input" value="${esc(state.settings.weatherCity)}" maxlength="40" />
      </div>
      <div class="grid-2" style="margin-top:10px">
        <div class="field"><label for="lat">Vĩ độ</label>
          <input id="lat" class="input" type="number" step="0.0001" value="${state.settings.weatherLat}" /></div>
        <div class="field"><label for="lon">Kinh độ</label>
          <input id="lon" class="input" type="number" step="0.0001" value="${state.settings.weatherLon}" /></div>
      </div>
      <button class="btn btn-block" data-save-weather style="margin-top:12px">${icon('check', 16)} Lưu vị trí thời tiết</button>
      <p class="hint" style="margin-top:8px">Toạ độ dùng cho API Open-Meteo. Bạn có thể lấy toạ độ trên Google Maps (nhấp chuột phải → Copy toạ độ).</p>
    </div>

    <div class="section-title">Dữ liệu</div>
    <div class="card">
      <div class="stack" style="gap:8px">
        <button class="btn btn-block" data-export>${icon('download', 16)} Xuất toàn bộ dữ liệu (JSON)</button>
        <button class="btn btn-block" data-import>${icon('upload', 16)} Nhập dữ liệu từ tệp JSON</button>
        <button class="btn btn-block btn-danger" data-reset>${icon('trash', 16)} Xoá toàn bộ dữ liệu</button>
      </div>
      <p class="hint" style="margin-top:10px">Dữ liệu nằm trong localStorage của Safari. Gỡ app khỏi màn hình chính hoặc xoá dữ liệu website sẽ xoá luôn dữ liệu này — hãy xuất bản sao lưu nếu cần.</p>
      <input type="file" id="import-file" accept="application/json,.json" class="hidden" />
    </div>

    <div class="section-title">Về ứng dụng</div>
    <div class="card">
      <div class="list">
        <div class="list-item"><span class="li-icon">${icon('info', 17)}</span><div class="li-body">
          <div class="li-title">Phiên bản</div><div class="li-sub">Phase 1 · MVP · build 2026.12</div></div></div>
        <div class="list-item"><span class="li-icon">${icon('wand', 17)}</span><div class="li-body">
          <div class="li-title">Bộ phân tích câu lệnh</div><div class="li-sub">Luật cục bộ, chạy trên thiết bị — không gửi câu lệnh ra ngoài</div></div></div>
        <div class="list-item"><span class="li-icon">${icon('shield', 17)}</span><div class="li-body">
          <div class="li-title">Quyền riêng tư</div><div class="li-sub">Không tài khoản, không analytics, không API key trong frontend</div></div></div>
        <button class="list-item" data-features>
          <span class="li-icon">${icon('list', 17)}</span>
          <div class="li-body"><div class="li-title">Tính năng đã hoạt động / đang mock</div>
          <div class="li-sub">Danh sách minh bạch từng hạng mục</div></div>
          <span class="chev">${icon('chevron', 15)}</span>
        </button>
      </div>
    </div>
  `;

  $$('[data-theme]', rootEl).forEach(btn => btn.addEventListener('click', () => {
    setThemeStore(btn.dataset.theme);
    document.documentElement.setAttribute('data-theme', getState().theme);
    render();
    toast('Đã đổi chế độ màu');
  }));

  $$('[data-widget]', rootEl).forEach(btn => btn.addEventListener('click', () => {
    toggleWidget(btn.dataset.widget);
    btn.setAttribute('aria-checked', String(getState().widgets[btn.dataset.widget]));
    toast('Đã lưu tuỳ chỉnh widget');
  }));

  $('[data-save-weather]', rootEl)?.addEventListener('click', () => {
    const city = $('#city', rootEl).value.trim() || 'Hà Nội';
    const lat = Number($('#lat', rootEl).value);
    const lon = Number($('#lon', rootEl).value);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      toast('Toạ độ không hợp lệ', 'err');
      return;
    }
    patch({ settings: { weatherCity: city, weatherLat: lat, weatherLon: lon } });
    toast('Đã lưu vị trí thời tiết');
  });

  $('[data-export]', rootEl)?.addEventListener('click', () => {
    downloadFile('smart-hub-backup.json', JSON.stringify(exportData(), null, 2), 'application/json');
    toast('Đã xuất bản sao lưu');
  });

  $('[data-import]', rootEl)?.addEventListener('click', () => $('#import-file', rootEl).click());
  $('#import-file', rootEl)?.addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      importData(parsed);
      toast('Đã nhập dữ liệu');
      render();
    } catch (err) {
      toast(err.message || 'Tệp không hợp lệ', 'err');
    } finally {
      event.target.value = '';
    }
  });

  $('[data-reset]', rootEl)?.addEventListener('click', () => {
    confirmSheet({
      title: 'Xoá toàn bộ dữ liệu?',
      message: 'Shortcut, workflow và việc cần làm sẽ trở về dữ liệu demo ban đầu. Thao tác này không thể hoàn tác.',
      confirmLabel: 'Xoá và đặt lại', danger: true,
      onConfirm: () => {
        resetAll();
        toast('Đã đặt lại dữ liệu demo');
        render();
      },
    });
  });

  $('[data-features]', rootEl)?.addEventListener('click', () => { location.hash = '#/profile'; });
}
