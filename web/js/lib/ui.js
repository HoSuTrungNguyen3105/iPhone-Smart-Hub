/**
 * Tiện ích giao diện dùng chung: toast, bottom sheet, định dạng ngày giờ,
 * sao chép, tải tệp và các mảnh HTML nhỏ.
 */
import { icon } from './icons.js';

export { icon };

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(value = '') {
  return String(value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/* ------------------------------- Định dạng -------------------------------- */

const VN = 'vi-VN';

export const greeting = (date = new Date()) => {
  const h = date.getHours();
  if (h < 5) return 'Khuya rồi';
  if (h < 11) return 'Chào buổi sáng';
  if (h < 14) return 'Chào buổi trưa';
  if (h < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
};

export const fmtClock = (date = new Date()) =>
  new Intl.DateTimeFormat(VN, { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);

export const fmtClockSeconds = (date = new Date()) =>
  new Intl.DateTimeFormat(VN, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(date);

export const fmtDateLong = (date = new Date()) => {
  const text = new Intl.DateTimeFormat(VN, { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export function fmtRelative(iso) {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const diff = Date.now() - then;
  const min = Math.round(diff / 60000);
  if (min < 1) return 'vừa xong';
  if (min < 60) return `${min} phút trước`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} ngày trước`;
  return new Intl.DateTimeFormat(VN, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(then));
}

/* --------------------------------- Toast ---------------------------------- */

let toastTimer = null;

export function toast(message, type = 'ok') {
  const host = $('#toast-root');
  if (!host) return;
  const node = document.createElement('div');
  node.className = `toast${type === 'err' ? ' err' : ''}`;
  node.innerHTML = `${icon(type === 'err' ? 'info' : 'check', 15)}<span>${esc(message)}</span>`;
  host.append(node);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    node.classList.add('out');
    setTimeout(() => node.remove(), 220);
  }, 2800);
}

/* ------------------------------- Bottom sheet ------------------------------ */

export function openSheet({ title, body = '', actions = [], onMount, onClose }) {
  const host = $('#modal-root') || document.body;
  host.innerHTML = '';
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  scrim.innerHTML = `
    <section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-grab"></div>
      <header class="sheet-head">
        <h2 class="grow">${esc(title)}</h2>
        <button class="btn-icon" data-close aria-label="Đóng">${icon('close')}</button>
      </header>
      <div class="sheet-body">${body}</div>
      ${actions.length ? `<footer class="sheet-foot">${actions.map((a, i) =>
        `<button class="btn ${a.variant || ''}" data-sheet-action="${i}">${a.icon ? icon(a.icon, 17) : ''}${esc(a.label)}</button>`).join('')}</footer>` : ''}
    </section>`;

  const close = () => {
    document.removeEventListener('keydown', onKey);
    host.innerHTML = '';
    onClose?.();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };

  scrim.addEventListener('click', (e) => {
    if (e.target === scrim || e.target.closest('[data-close]')) close();
  });
  $$('[data-sheet-action]', scrim).forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = actions[Number(btn.dataset.sheetAction)];
      action?.onClick?.({ close });
      if (!action?.keepOpen) close();
    });
  });
  document.addEventListener('keydown', onKey);
  host.append(scrim);
  onMount?.(scrim, close);

  const focusTarget = scrim.querySelector('.sheet-body input, .sheet-body textarea, .sheet-foot .btn');
  if (focusTarget && !matchMedia('(pointer: coarse)').matches) focusTarget.focus();
  return { close, el: scrim };
}

export function confirmSheet({ title, message, confirmLabel = 'Xác nhận', danger = false, onConfirm }) {
  return openSheet({
    title,
    body: `<p class="muted" style="font-size:14px;line-height:1.5">${esc(message)}</p>`,
    actions: [
      { label: 'Huỷ', variant: 'btn-ghost' },
      { label: confirmLabel, variant: danger ? 'btn-danger' : 'btn-primary', onClick: onConfirm },
    ],
  });
}

/* ------------------------------ Clipboard / tệp ---------------------------- */

export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      if (!ok) throw new Error('copy-failed');
    }
    toast('Đã sao chép vào clipboard');
    return true;
  } catch {
    toast('Thiết bị chặn truy cập clipboard. Hãy chọn nội dung và sao chép thủ công.', 'err');
    return false;
  }
}

export function downloadFile(filename, text, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/* ---------------------------------- Mảnh UI -------------------------------- */

export const KIND_META = {
  trigger: { label: 'Kích hoạt', icon: 'play' },
  condition: { label: 'Điều kiện', icon: 'sliders' },
  action: { label: 'Hành động', icon: 'bolt' },
  ai: { label: 'AI', icon: 'sparkles' },
  output: { label: 'Kết quả', icon: 'check' },
  unsupported: { label: 'Không khả thi', icon: 'info' },
};

export const CATEGORIES = ['Productivity', 'AI Tools', 'Security', 'Communication', 'Entertainment', 'Daily Routine', 'Custom'];

export const CATEGORY_VI = {
  Productivity: 'Năng suất',
  'AI Tools': 'Công cụ AI',
  Security: 'Bảo mật',
  Communication: 'Giao tiếp',
  Entertainment: 'Giải trí',
  'Daily Routine': 'Thói quen hằng ngày',
  Custom: 'Tùy chỉnh',
};

export const catIcon = {
  Productivity: 'bolt',
  'AI Tools': 'sparkles',
  Security: 'shield',
  Communication: 'mail',
  Entertainment: 'play',
  'Daily Routine': 'sun',
  Custom: 'more',
};

export const PLATFORM_META = {
  web: { label: 'Web App', badge: 'badge-web', hint: 'Chạy trực tiếp trong trình duyệt.' },
  shortcuts: { label: 'Apple Shortcuts', badge: 'badge-shortcuts', hint: 'Cần một Shortcut đã tạo trên iPhone.' },
  api: { label: 'API bên ngoài', badge: 'badge-api', hint: 'Cần backend + API key. Phase 1 hiển thị bước này nhưng chưa gọi mạng.' },
  unsupported: { label: 'Không khả thi', badge: 'badge-unsupported', hint: 'iOS không cho phép — xem phương án thay thế.' },
};

export function platformBadge(platform) {
  const meta = PLATFORM_META[platform] || PLATFORM_META.web;
  return `<span class="badge ${meta.badge}">${esc(meta.label)}</span>`;
}

/** Danh sách block của workflow (dùng lại ở composer và thư viện). */
export function renderBlocks(blocks, { compact = false, tools = false } = {}) {
  if (!blocks?.length) {
    return `<div class="empty">${icon('list', 28)}<b>Chưa có bước nào</b>Hãy nhập câu lệnh để tạo quy trình.</div>`;
  }
  return `<div class="block-list">${blocks.map((block, index) => {
    const meta = KIND_META[block.kind] || KIND_META.action;
    const alt = block.alternative;
    return `
      <article class="block" data-kind="${esc(block.kind)}" data-index="${index}">
        <span class="b-index">${index + 1}</span>
        <div class="b-top">
          <span class="b-kind">${esc(meta.label)}</span>
          ${platformBadge(block.platform)}
          ${block.assumed ? '<span class="pill tiny" style="padding:1px 7px">tự đề xuất</span>' : ''}
        </div>
        <h3 class="b-title">${esc(block.title)}</h3>
        <p class="b-detail">${esc(block.detail)}</p>
        ${compact ? '' : `<p class="b-note">${icon('info', 12)}<span>${esc((PLATFORM_META[block.platform] || {}).hint || '')}</span></p>`}
        ${alt ? `<p class="b-note">${icon('refresh', 12)}<span><b>${esc(alt.title)}:</b> ${esc(alt.detail)}</span></p>` : ''}
        ${tools ? `<div class="b-tools">
          <button class="btn-icon" data-block-up="${index}" aria-label="Chuyển lên" ${index === 0 ? 'disabled' : ''}>${icon('chevron', 15)}</button>
          <button class="btn-icon" data-block-down="${index}" aria-label="Chuyển xuống" ${index === blocks.length - 1 ? 'disabled' : ''}>${icon('chevron', 15)}</button>
          <button class="btn-icon" data-block-edit="${index}" aria-label="Sửa bước">${icon('edit', 15)}</button>
          <button class="btn-icon" data-block-remove="${index}" aria-label="Xoá bước">${icon('trash', 15)}</button>
        </div>` : ''}
      </article>`;
  }).join('')}</div>`;
}

export function emptyState(title, note, iconName = 'list') {
  return `<div class="empty">${icon(iconName, 30)}<b>${esc(title)}</b><span class="tiny">${esc(note)}</span></div>`;
}
