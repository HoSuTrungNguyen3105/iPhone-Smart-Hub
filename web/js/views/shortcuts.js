/**
 * My Shortcuts — quản lý Shortcut cá nhân.
 * Chạy được Shortcut đã cài trên iPhone qua URL scheme; nếu chưa có thì hướng
 * dẫn tạo, không giả vờ đã chạy.
 */
import {
  getState, addShortcut, updateShortcut, deleteShortcut, toggleFavorite, logRun,
} from '../store.js';
import {
  icon, esc, $, $$, toast, openSheet, confirmSheet, copyText,
  fmtRelative, emptyState, catIcon, CATEGORIES, CATEGORY_VI,
} from '../lib/ui.js';
import { buildRunUrl } from '../engine/composer.js';

let filter = { query: '', category: 'all', onlyFavorites: false };
let rootEl = null;

export function mount(root) {
  rootEl = root;
  root.innerHTML = `
    <header class="page-head">
      <div class="grow">
        <h1 class="page-title">Shortcut</h1>
        <p class="page-sub">Danh mục Shortcut của bạn. Bấm “Chạy” để mở Shortcuts trên iPhone bằng URL scheme.</p>
      </div>
    </header>

    <div class="search-wrap">
      ${icon('search', 16)}
      <input class="input" id="sc-search" type="search" placeholder="Tìm theo tên hoặc mô tả…" value="${esc(filter.query)}" autocomplete="off" aria-label="Tìm Shortcut" />
    </div>

    <div class="chip-row" id="sc-filters"></div>
    <div id="sc-list" style="margin-top:10px"></div>
    <div style="height:70px"></div>
    <button class="fab" data-new>${icon('plus', 18)} Shortcut mới</button>
  `;

  renderFilters();
  renderList();

  $('#sc-search', root).addEventListener('input', (e) => {
    filter.query = e.target.value;
    renderList();
  });

  root.addEventListener('click', onClick);
  return () => { rootEl = null; };
}

function renderFilters() {
  const host = $('#sc-filters', rootEl);
  const items = [{ id: 'all', label: 'Tất cả' }, { id: 'fav', label: '★ Yêu thích' },
    ...CATEGORIES.map(c => ({ id: c, label: CATEGORY_VI[c] }))];
  host.innerHTML = items.map(item => {
    const active = item.id === 'fav' ? filter.onlyFavorites
      : item.id === 'all' ? (!filter.onlyFavorites && filter.category === 'all')
      : (!filter.onlyFavorites && filter.category === item.id);
    return `<button class="chip ${active ? 'is-active' : ''}" data-filter="${esc(item.id)}">${esc(item.label)}</button>`;
  }).join('');
}

function matches(shortcut) {
  const q = filter.query.trim().toLowerCase();
  if (q) {
    const haystack = `${shortcut.name} ${shortcut.description} ${CATEGORY_VI[shortcut.category] || ''}`.toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  if (filter.onlyFavorites && !shortcut.favorite) return false;
  if (!filter.onlyFavorites && filter.category !== 'all' && shortcut.category !== filter.category) return false;
  return true;
}

function renderList() {
  const host = $('#sc-list', rootEl);
  if (!host) return;
  const state = getState();
  const list = state.shortcuts.filter(matches);

  if (!list.length) {
    host.innerHTML = emptyState(
      state.shortcuts.length ? 'Không có Shortcut phù hợp' : 'Chưa có Shortcut nào',
      state.shortcuts.length ? 'Thử xoá bộ lọc hoặc từ khoá khác.' : 'Bấm “Shortcut mới” để thêm mục đầu tiên.',
      'bolt',
    );
    return;
  }

  host.innerHTML = `<div class="stack">${list.map(s => `
    <article class="sc-card" data-card="${esc(s.id)}">
      <span class="sc-icon">${icon(catIcon[s.category] || 'bolt', 20)}</span>
      <div class="sc-body">
        <div class="sc-name">
          <span class="grow" style="min-width:0;overflow-wrap:anywhere">${esc(s.name)}</span>
          ${s.favorite ? `<span class="star" title="Yêu thích">${icon('star', 13)}</span>` : ''}
        </div>
        <p class="sc-desc">${esc(s.description || 'Chưa có mô tả.')}</p>
        <div class="sc-meta">
          <span class="pill tiny" style="padding:2px 8px">${esc(CATEGORY_VI[s.category] || s.category)}</span>
          <span class="tiny">thêm ${esc(fmtRelative(s.createdAt))}</span>
        </div>
        <div class="sc-actions">
          <button class="btn btn-sm btn-primary" data-run="${esc(s.id)}">${icon('play', 14)} Chạy</button>
          <button class="btn-icon" data-fav="${esc(s.id)}" aria-label="${s.favorite ? 'Bỏ yêu thích' : 'Đánh dấu yêu thích'}" aria-pressed="${s.favorite}">${icon('star', 15)}</button>
          <button class="btn-icon" data-edit="${esc(s.id)}" aria-label="Chỉnh sửa">${icon('edit', 15)}</button>
          <button class="btn-icon" data-guide="${esc(s.id)}" aria-label="Hướng dẫn tạo">${icon('file', 15)}</button>
        </div>
      </div>
    </article>`).join('')}</div>`;
}

function onClick(event) {
  const filterBtn = event.target.closest('[data-filter]');
  if (filterBtn) {
    const id = filterBtn.dataset.filter;
    if (id === 'fav') { filter.onlyFavorites = true; filter.category = 'all'; }
    else if (id === 'all') { filter.onlyFavorites = false; filter.category = 'all'; }
    else { filter.onlyFavorites = false; filter.category = id; }
    renderFilters();
    renderList();
    return;
  }
  if (event.target.closest('[data-new]')) { shortcutForm(); return; }

  const fav = event.target.closest('[data-fav]');
  if (fav) {
    toggleFavorite(fav.dataset.fav);
    renderList();
    return;
  }
  const edit = event.target.closest('[data-edit]');
  if (edit) {
    const item = getState().shortcuts.find(s => s.id === edit.dataset.edit);
    if (item) shortcutForm(item);
    return;
  }
  const guide = event.target.closest('[data-guide]');
  if (guide) {
    const item = getState().shortcuts.find(s => s.id === guide.dataset.guide);
    if (item) showGuide(item);
    return;
  }
  const run = event.target.closest('[data-run]');
  if (run) { runShortcut(run.dataset.run); return; }
}

function runShortcut(id) {
  const item = getState().shortcuts.find(s => s.id === id);
  if (!item) return;
  const url = item.runUrl?.trim() || buildRunUrl(item.shortcutName || item.name);
  logRun(item);
  openSheet({
    title: `Chạy “${item.name}”`,
    body: `
      <p class="muted" style="font-size:14px;line-height:1.55">
        Smart Hub mở liên kết <span class="mono">shortcuts://</span> trên thiết bị này.
        Nếu bạn chưa tạo Shortcut tên <b>${esc(item.shortcutName || item.name)}</b> trong ứng dụng Shortcuts, iOS sẽ báo không tìm thấy.
      </p>
      <div class="mono" style="padding:10px 12px;border-radius:12px;background:var(--bg-input);border:1px solid var(--stroke);word-break:break-all">${esc(url)}</div>
      <div class="warn-box">${icon('info', 16)}<span>Không có cách nào để website biết Shortcut đã được cài hay chưa. Hãy kiểm tra một lần, sau đó đánh dấu để ghi nhớ.</span></div>
    `,
    actions: [
      { label: 'Đóng', variant: 'btn-ghost' },
      { label: 'Sao chép liên kết', icon: 'copy', onClick: () => copyText(url) },
      {
        label: 'Mở Shortcuts', variant: 'btn-primary', icon: 'external', onClick: ({ close }) => {
          close();
          window.location.href = url;
          setTimeout(() => toast('Nếu Shortcuts không mở, hãy kiểm tra tên Shortcut.'), 1200);
        },
      },
    ],
  });
}

function showGuide(item) {
  const name = item.shortcutName || item.name;
  const text = [
    `SHORTCUT CẦN TẠO: ${name}`,
    '',
    '1. Mở ứng dụng Shortcuts → tab Shortcuts → nút +.',
    `2. Đổi tên Shortcut thành: ${name}  (tên phải khớp chính xác).`,
    '3. Thêm các hành động theo mô tả:',
    `   ${item.description || 'Chưa có mô tả.'}`,
    '4. Bấm Done. Nếu Shortcut cần nhận dữ liệu, bật “Show in Share Sheet”.',
    '5. Quay lại Smart Hub và bấm Chạy để mở bằng shortcuts://run-shortcut.',
    '',
    'LƯU Ý: Apple luôn hỏi xác nhận khi cài Shortcut từ liên kết. Website không thể bỏ qua bước này.',
  ].join('\n');

  openSheet({
    title: 'Tạo Shortcut trên iPhone',
    body: `
      <pre class="steps">${esc(text)}</pre>
      <div class="info-box">${icon('shield', 16)}<span>Hướng dẫn này chỉ đọc — bạn tự tạo Shortcut trong ứng dụng của Apple, Smart Hub không cài hộ.</span></div>
    `,
    actions: [
      { label: 'Đóng', variant: 'btn-ghost' },
      { label: 'Sao chép', variant: 'btn-primary', icon: 'copy', onClick: () => copyText(text) },
    ],
  });
}

function shortcutForm(existing = null) {
  const isEdit = Boolean(existing);
  const item = existing || { name: '', description: '', category: 'Custom', shortcutName: '', runUrl: '' };

  openSheet({
    title: isEdit ? 'Sửa Shortcut' : 'Shortcut mới',
    body: `
      <div class="field">
        <label for="f-name">Tên hiển thị *</label>
        <input id="f-name" class="input" maxlength="60" value="${esc(item.name)}" placeholder="Bắt đầu ngày mới" />
      </div>
      <div class="field">
        <label for="f-desc">Mô tả</label>
        <textarea id="f-desc" class="textarea" maxlength="240" placeholder="Shortcut này làm gì?">${esc(item.description || '')}</textarea>
      </div>
      <div class="field">
        <label for="f-cat">Danh mục</label>
        <select id="f-cat" class="select">
          ${CATEGORIES.map(c => `<option value="${c}" ${item.category === c ? 'selected' : ''}>${esc(CATEGORY_VI[c])}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label for="f-shortcut">Tên Shortcut trong ứng dụng Shortcuts</label>
        <input id="f-shortcut" class="input" maxlength="80" value="${esc(item.shortcutName || '')}" placeholder="Phải khớp chính xác tên trên máy" />
        <span class="hint">Smart Hub dùng tên này để tạo liên kết <span class="mono">shortcuts://run-shortcut?name=…</span></span>
      </div>
      <div class="switch">
        <div class="switch-text"><b>Đánh dấu yêu thích</b><span>Hiện trên Dashboard</span></div>
        <button class="toggle" role="switch" aria-checked="${Boolean(item.favorite)}" data-toggle-fav aria-label="Yêu thích"></button>
      </div>
    `,
    actions: [
      ...(isEdit ? [{ label: 'Xoá', variant: 'btn-danger', icon: 'trash', keepOpen: true, onClick: ({ close }) => {
        close();
        confirmSheet({
          title: 'Xoá Shortcut?',
          message: `“${item.name}” sẽ bị xoá khỏi Smart Hub. Shortcut trên iPhone vẫn còn nguyên.`,
          confirmLabel: 'Xoá', danger: true,
          onConfirm: () => {
            deleteShortcut(item.id);
            toast('Đã xoá Shortcut khỏi danh sách');
            renderList();
          },
        });
      } }] : []),
      { label: 'Huỷ', variant: 'btn-ghost' },
      {
        label: isEdit ? 'Lưu' : 'Thêm Shortcut', variant: 'btn-primary', keepOpen: true,
        onClick: ({ close }) => {
          const host = $('#modal-root');
          const name = $('#f-name', host)?.value.trim();
          if (!name) { toast('Hãy nhập tên hiển thị', 'err'); return; }
          const payload = {
            name,
            description: $('#f-desc', host)?.value.trim() || '',
            category: $('#f-cat', host)?.value || 'Custom',
            shortcutName: $('#f-shortcut', host)?.value.trim() || name,
            favorite: $('[data-toggle-fav]', host)?.getAttribute('aria-checked') === 'true',
          };
          if (isEdit) {
            updateShortcut(item.id, payload);
            toast('Đã cập nhật Shortcut');
          } else {
            addShortcut(payload);
            toast('Đã thêm Shortcut');
          }
          close();
          renderList();
        },
      },
    ],
    onMount: (scrim) => {
      const toggle = $('[data-toggle-fav]', scrim);
      toggle?.addEventListener('click', () => {
        const next = toggle.getAttribute('aria-checked') !== 'true';
        toggle.setAttribute('aria-checked', String(next));
      });
    },
  });
}
