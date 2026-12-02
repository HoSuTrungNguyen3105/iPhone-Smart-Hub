/**
 * Hồ sơ — thông tin thiết bị, tính năng đã hoạt động / đang mock,
 * và hướng dẫn cài lên màn hình chính.
 */
import { getState } from '../store.js';
import { icon, esc, $, $$, toast, openSheet, copyText } from '../lib/ui.js';
import { FEATURE_STATUS } from '../data/demo.js';

let rootEl = null;

export function mount(root) {
  rootEl = root;
  const state = getState();
  const totalRuns = state.activity.filter(a => /mở Shortcut/i.test(a.text)).length;

  rootEl.innerHTML = `
    <header class="page-head">
      <div class="grow">
        <h1 class="page-title">Hồ sơ</h1>
        <p class="page-sub">Thiết bị, tính năng và giới hạn thực tế của Phase 1.</p>
      </div>
    </header>

    <section class="hero" style="padding:16px 18px">
      <div class="row" style="gap:13px">
        <div class="card-icon" style="width:52px;height:52px;border-radius:16px">${icon('user', 24)}</div>
        <div class="grow">
          <div style="font-size:17px;font-weight:650">Người dùng Smart Hub</div>
          <div class="tiny">Dữ liệu cục bộ · không tài khoản</div>
        </div>
      </div>
      <div class="row" style="margin-top:14px;gap:8px;flex-wrap:wrap">
        <span class="pill">${icon('bolt', 13)} ${state.shortcuts.length} Shortcut</span>
        <span class="pill">${icon('sparkles', 13)} ${state.workflows.length} workflow</span>
        <span class="pill">${icon('play', 13)} ${totalRuns} lần mở</span>
      </div>
    </section>

    <div class="section-title">Cài lên màn hình chính</div>
    <div class="card">
      <div class="list">
        <div class="list-item"><span class="li-icon">1</span><div class="li-body">
          <div class="li-title">Mở bằng Safari</div>
          <div class="li-sub">Trên iPhone, Chrome không hỗ trợ đầy đủ Add to Home Screen cho PWA.</div></div></div>
        <div class="list-item"><span class="li-icon">2</span><div class="li-body">
          <div class="li-title">Bấm nút Chia sẻ</div>
          <div class="li-sub">Biểu tượng ô vuông có mũi tên lên ở thanh dưới.</div></div></div>
        <div class="list-item"><span class="li-icon">3</span><div class="li-body">
          <div class="li-title">Chọn “Thêm vào màn hình chính”</div>
          <div class="li-sub">Ứng dụng mở toàn màn hình, không có thanh địa chỉ.</div></div></div>
      </div>
      <button class="btn btn-block btn-primary" data-install-help style="margin-top:12px">${icon('download', 16)} Xem hướng dẫn chi tiết</button>
    </div>

    <div class="section-title">Trạng thái tính năng</div>
    ${FEATURE_STATUS.map(group => `
      <div class="card" style="margin-bottom:10px">
        <div class="card-head"><span class="card-icon">${icon(group.group.startsWith('Hoạt động đầy đủ') ? 'check' : group.group.startsWith('Chưa') ? 'info' : 'cloud', 17)}</span>
          <h2 class="grow" style="font-size:14px">${esc(group.group)}</h2></div>
        <ul class="muted" style="font-size:13px;line-height:1.55;padding-left:18px;margin:0">
          ${group.items.map(item => `<li style="margin-bottom:4px">${esc(item)}</li>`).join('')}
        </ul>
      </div>`).join('')}

    <div class="section-title">Giới hạn của nền tảng Web trên iOS</div>
    <div class="card">
      <div class="stack" style="gap:8px">
        ${[
          ['Đọc mức pin liên tục', 'Không có API cho web. Chỉ Shortcut automation làm được.'],
          ['Bật/tắt Wi-Fi, Bluetooth', 'Web không điều khiển được. Shortcut chỉ mở trang Cài đặt.'],
          ['Đọc thông báo của ứng dụng khác', 'iOS chặn hoàn toàn với Web và Shortcuts.'],
          ['Chạy nền vô hạn', 'Safari tạm dừng tab khi không dùng.'],
          ['Đọc clipboard ngầm', 'iOS chỉ cho đọc sau thao tác người dùng.'],
          ['Tự cài Shortcut', 'Apple luôn yêu cầu xác nhận khi thêm Shortcut.'],
        ].map(([title, note]) => `
          <div class="row" style="align-items:flex-start;gap:9px">
            <span style="color:var(--danger);flex:none;margin-top:1px">${icon('close', 14)}</span>
            <div><div style="font-size:13.5px;font-weight:600">${esc(title)}</div>
            <div class="tiny">${esc(note)}</div></div>
          </div>`).join('')}
      </div>
      <div class="info-box" style="margin-top:12px">${icon('info', 16)}<span>Smart Hub không dựng nút giả cho những việc này. Mỗi tính năng đều ghi rõ ai thực thi: Web App, Apple Shortcuts, API hay không khả thi.</span></div>
    </div>

    <div class="section-title">Nhật ký hoạt động</div>
    <div class="card">
      ${state.activity.length ? `<div class="list">${state.activity.slice(0, 12).map(a => `
        <div class="list-item"><span class="li-icon">${icon(a.icon || 'bolt', 16)}</span>
          <div class="li-body"><div class="li-title" style="font-size:13.5px;font-weight:550">${esc(a.text)}</div>
          <div class="li-sub">${new Date(a.at).toLocaleString('vi-VN')}</div></div></div>`).join('')}</div>`
        : '<p class="muted tiny">Chưa có hoạt động.</p>'}
    </div>

    <div class="section-title">Kết nối iPhone của bạn</div>
    <div class="card">
      <p class="muted" style="font-size:13.5px;line-height:1.55">
        Để thiết bị cập nhật mức pin, tạo một Shortcut gồm: <b>Get Battery Level</b> →
        <b>URL</b> <span class="mono">https://&lt;domain&gt;/?battery=[Battery Level]</span> →
        <b>Open URLs</b>. Khi chạy, Dashboard sẽ hiển thị mức pin thật kèm thời điểm cập nhật.
      </p>
      <button class="btn btn-sm btn-block" data-copy-battery style="margin-top:10px">${icon('copy', 15)} Sao chép mẫu URL</button>
    </div>

    <div style="height:16px"></div>
  `;

  rootEl.addEventListener('click', (event) => {
    if (event.target.closest('[data-install-help]')) {
      openSheet({
        title: 'Thêm vào màn hình chính',
        body: `
          <ol class="muted" style="font-size:13.5px;line-height:1.75;padding-left:18px;margin:0">
            <li>Mở địa chỉ Smart Hub bằng <b>Safari</b> trên iPhone.</li>
            <li>Bấm nút <b>Chia sẻ</b> ở thanh công cụ dưới.</li>
            <li>Kéo xuống, chọn <b>Thêm vào màn hình chính</b>.</li>
            <li>Đặt tên “Smart Hub” và bấm <b>Thêm</b>.</li>
          </ol>
          <div class="warn-box" style="margin-top:12px">${icon('info', 16)}<span>Bản cài màn hình chính dùng chung dữ liệu localStorage với Safari cùng domain. Nếu bạn cài bản deploy HTTPS, service worker sẽ cache giao diện để mở nhanh hơn.</span></div>
        `,
        actions: [{ label: 'Đã hiểu', variant: 'btn-primary' }],
      });
      return;
    }
    if (event.target.closest('[data-copy-battery]')) {
      const base = `${location.origin}${location.pathname}`;
      copyText(`${base}?battery=[Battery Level]`);
    }
  });

  return () => { rootEl = null; };
}
