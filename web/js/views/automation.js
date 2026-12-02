/**
 * Automation Studio — thư viện workflow + xem chi tiết.
 *
 * Phase 1 chỉ làm phần chạy được thật: lưu, mở, sửa tên, nhân bản, xoá, xuất
 * hướng dẫn và xuất JSON. Không có nút "chạy tự động" giả — mọi automation
 * thật đều do iOS thực thi.
 */
import { getState, updateWorkflow, deleteWorkflow, duplicateWorkflow } from '../store.js';
import {
  icon, esc, $, toast, openSheet, confirmSheet, copyText, downloadFile,
  fmtRelative, renderBlocks, emptyState, KIND_META,
} from '../lib/ui.js';
import { toInstructions } from '../engine/composer.js';

let rootEl = null;
let detailId = null;
let currentWf = null;   // workflow đang mở ở trang chi tiết

export function mount(root, ctx) {
  rootEl = root;
  detailId = ctx?.param || null;
  currentWf = null;

  // Một listener duy nhất cho cả hai trạng thái (danh sách / chi tiết).
  if (!root.dataset.bound) {
    root.dataset.bound = '1';
    root.addEventListener('click', onRootClick);
  }

  if (detailId) renderDetail();
  else renderList();

  return () => { rootEl = null; currentWf = null; };
}

function onRootClick(event) {
  if (detailId) { onDetailClick(event); return; }

  const open = event.target.closest('[data-open]');
  if (open) { location.hash = `#/automation/${encodeURIComponent(open.dataset.open)}`; return; }

  const guide = event.target.closest('[data-guide]');
  if (guide) { openGuide(guide.dataset.guide); return; }

  const more = event.target.closest('[data-more]');
  if (more) openActions(more.dataset.more);
}

/* --------------------------------- Danh sách ------------------------------- */

function renderList() {
  const state = getState();
  const total = state.workflows.length;
  const shortcutSteps = state.workflows.reduce(
    (n, w) => n + (w.blocks || []).filter(b => b.platform === 'shortcuts').length, 0);
  const aiSteps = state.workflows.reduce(
    (n, w) => n + (w.blocks || []).filter(b => b.platform === 'api').length, 0);

  rootEl.innerHTML = `
    <header class="page-head">
      <div class="grow">
        <h1 class="page-title">Tự động hoá</h1>
        <p class="page-sub">Thư viện quy trình đã lưu. Mỗi quy trình là bản thiết kế để bạn tạo Shortcut trên iPhone.</p>
      </div>
      <a class="btn btn-sm btn-primary" href="#/ai">${icon('wand', 15)} Tạo mới</a>
    </header>

    <div class="grid-2" style="margin-bottom:14px">
      <div class="card tight"><div class="metric">
        <span class="k">Workflow</span><span class="v">${total}</span><span class="s">đã lưu trên thiết bị</span>
      </div></div>
      <div class="card tight"><div class="metric">
        <span class="k">Bước</span><span class="v">${shortcutSteps}</span><span class="s">cần Apple Shortcuts</span>
      </div></div>
    </div>

    <div class="card tight" style="margin-bottom:14px">
      <p class="muted" style="font-size:13px;line-height:1.5">
        ${aiSteps} bước cần API/AI. Phase 1 chưa gọi mạng cho các bước này — bạn sẽ thấy nhãn
        <span class="badge badge-api">API bên ngoài</span> và hướng dẫn cấu hình.
      </p>
    </div>

    <div id="wf-list"></div>

    <div class="section-title">Nhật ký thực thi</div>
    <div class="card">
      <div class="empty" style="padding:18px 8px">
        ${icon('clock', 26)}
        <b>Chưa có bản ghi thực thi</b>
        <span class="tiny">Phase 1 không chạy workflow phía server. Nhật ký thực thi thuộc Phase 2 (n8n + backend).</span>
      </div>
    </div>
  `;

  const host = $('#wf-list', rootEl);
  if (!state.workflows.length) {
    host.innerHTML = emptyState('Thư viện đang trống', 'Mở AI Composer để tạo workflow đầu tiên.', 'sparkles');
    return;
  }

  host.innerHTML = state.workflows.map(wf => `
    <article class="wf-card" data-id="${esc(wf.id)}">
      <div class="wf-title">${icon('sparkles', 15)}<span class="grow" style="min-width:0;overflow-wrap:anywhere">${esc(wf.title)}</span></div>
      <div class="wf-sub">${(wf.blocks || []).length} bước · ${esc(fmtRelative(wf.createdAt))}${wf.source === 'demo' ? ' · dữ liệu demo' : ''}</div>
      <div class="flow-dots">${(wf.blocks || []).slice(0, 10).map(b => `<i data-k="${esc(b.kind)}"></i>`).join('')}</div>
      <div class="row" style="gap:6px;margin-top:11px">
        <button class="btn btn-sm btn-primary grow" data-open="${esc(wf.id)}">${icon('arrow', 14)} Mở</button>
        <button class="btn btn-sm" data-guide="${esc(wf.id)}">${icon('file', 14)} Hướng dẫn</button>
        <button class="btn-icon" data-more="${esc(wf.id)}" aria-label="Thêm thao tác">${icon('more', 16)}</button>
      </div>
    </article>`).join('');
}

/* --------------------------------- Chi tiết -------------------------------- */

function renderDetail() {
  const state = getState();
  const wf = state.workflows.find(w => w.id === detailId);
  currentWf = wf || null;

  if (!wf) {
    rootEl.innerHTML = `
      <header class="page-head"><div class="grow"><h1 class="page-title">Không tìm thấy</h1>
      <p class="page-sub">Workflow này có thể đã bị xoá.</p></div></header>
      <a class="btn btn-block" href="#/automation">${icon('arrow', 16)} Về thư viện</a>`;
    return;
  }

  const counts = (wf.blocks || []).reduce((acc, b) => {
    acc[b.platform] = (acc[b.platform] || 0) + 1;
    return acc;
  }, {});
  const labels = {
    web: 'Web App xử lý trực tiếp',
    shortcuts: 'Cần Apple Shortcuts',
    api: 'Cần API key (chưa gọi mạng)',
    unsupported: 'Không khả thi',
  };

  rootEl.innerHTML = `
    <button class="btn btn-sm btn-ghost" data-back style="margin-bottom:8px">${icon('chevron', 15)} Thư viện</button>

    <header class="page-head">
      <div class="grow">
        <h1 class="page-title" style="font-size:24px">${esc(wf.title)}</h1>
        <p class="page-sub">${esc(wf.prompt || wf.description || 'Không có mô tả')}</p>
      </div>
    </header>

    <div class="summary-row" style="margin-top:0">
      <span class="pill">${(wf.blocks || []).length} bước</span>
      ${wf.confidence ? `<span class="pill">${Math.round(wf.confidence * 100)}% tin cậy</span>` : ''}
      <span class="pill">${esc(fmtRelative(wf.createdAt))}</span>
      ${wf.source === 'demo' ? '<span class="pill">demo</span>' : ''}
    </div>

    ${renderBlocks(wf.blocks || [], { tools: false })}

    <div class="card" style="margin-top:14px">
      <div class="card-head"><span class="card-icon">${icon('sliders', 17)}</span><h2 class="grow">Thao tác</h2></div>
      <div class="stack" style="gap:8px">
        <button class="btn btn-primary btn-block" data-run-guide>${icon('bolt', 16)} Xem cách chạy trên iPhone</button>
        <button class="btn btn-block" data-copy>${icon('copy', 16)} Sao chép hướng dẫn tạo Shortcut</button>
        <button class="btn btn-block" data-rename>${icon('edit', 16)} Đổi tên workflow</button>
        <button class="btn btn-block" data-duplicate>${icon('copy', 16)} Nhân bản</button>
        <button class="btn btn-block" data-export>${icon('download', 16)} Xuất JSON workflow</button>
        <button class="btn btn-block btn-danger" data-delete>${icon('trash', 16)} Xoá workflow</button>
      </div>
    </div>

    <div class="card" style="margin-top:12px">
      <div class="card-head"><span class="card-icon">${icon('info', 17)}</span><h2 class="grow">Phần nào chạy thật?</h2></div>
      <div class="stack" style="gap:6px">
        ${Object.entries(counts).map(([platform, n]) => `
          <div class="row" style="justify-content:space-between">
            <span class="muted" style="font-size:13px">${esc(labels[platform] || platform)}</span>
            <span class="pill tiny">${n}</span>
          </div>`).join('')}
      </div>
      <p class="hint" style="margin-top:10px">Workflow này là bản thiết kế. iOS chỉ chạy khi bạn đã tạo Shortcut tương ứng và tự bấm chạy hoặc bật automation.</p>
    </div>
  `;
}

function onDetailClick(event) {
  const wf = currentWf;
  if (!wf) {
    if (event.target.closest('[data-back]')) location.hash = '#/automation';
    return;
  }

  if (event.target.closest('[data-back]')) { location.hash = '#/automation'; return; }

  if (event.target.closest('[data-run-guide]')) { openRunGuide(wf); return; }

  if (event.target.closest('[data-copy]')) {
    copyText(toInstructions({
      ...wf,
      blocks: wf.blocks || [],
      engine: 'local-rules',
      confidence: wf.confidence || 0,
      notes: [],
    }));
    return;
  }

  if (event.target.closest('[data-rename]')) { renameSheet(wf); return; }

  if (event.target.closest('[data-duplicate]')) {
    const copy = duplicateWorkflow(wf.id);
    if (copy) {
      toast('Đã nhân bản workflow');
      location.hash = '#/automation';
    }
    return;
  }

  if (event.target.closest('[data-export]')) {
    const payload = {
      app: 'iPhone Smart Hub',
      phase: 1,
      exportedAt: new Date().toISOString(),
      workflow: wf,
    };
    downloadFile(`${slug(wf.title)}.json`, JSON.stringify(payload, null, 2), 'application/json');
    toast('Đã xuất tệp JSON');
    return;
  }

  if (event.target.closest('[data-delete]')) {
    confirmSheet({
      title: 'Xoá workflow?',
      message: `“${wf.title}” sẽ bị xoá khỏi thư viện trên thiết bị này. Không thể hoàn tác.`,
      confirmLabel: 'Xoá',
      danger: true,
      onConfirm: () => {
        deleteWorkflow(wf.id);
        toast('Đã xoá workflow');
        location.hash = '#/automation';
      },
    });
  }
}

/* --------------------------------- Tiện ích -------------------------------- */

function slug(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50) || 'workflow';
}

function renameSheet(wf) {
  openSheet({
    title: 'Đổi tên workflow',
    body: `<div class="field"><label for="r-title">Tên mới</label>
      <input id="r-title" class="input" value="${esc(wf.title)}" maxlength="80" /></div>`,
    actions: [
      { label: 'Huỷ', variant: 'btn-ghost' },
      {
        label: 'Lưu', variant: 'btn-primary', keepOpen: true,
        onClick: ({ close }) => {
          const value = $('#r-title', $('#modal-root'))?.value.trim();
          if (!value) { toast('Tên không được để trống', 'err'); return; }
          updateWorkflow(wf.id, { title: value });
          close();
          toast('Đã đổi tên');
          renderDetail();
        },
      },
    ],
  });
}

function openGuide(id) {
  const wf = getState().workflows.find(w => w.id === id);
  if (!wf) return;
  const text = toInstructions({ ...wf, engine: 'local-rules', confidence: wf.confidence || 0, notes: [] });
  openSheet({
    title: wf.title,
    body: `<pre class="steps">${esc(text)}</pre>
      <div class="info-box">${icon('info', 16)}<span>Đây là hướng dẫn, không phải hành động tự động. Bạn tạo Shortcut trong ứng dụng của Apple.</span></div>`,
    actions: [
      { label: 'Đóng', variant: 'btn-ghost' },
      { label: 'Sao chép', variant: 'btn-primary', icon: 'copy', onClick: () => copyText(text) },
    ],
  });
}

function openActions(id) {
  const wf = getState().workflows.find(w => w.id === id);
  if (!wf) return;
  openSheet({
    title: wf.title,
    body: `<div class="stack" style="gap:8px">
      <button class="btn btn-block" data-a="open">${icon('arrow', 16)} Mở chi tiết</button>
      <button class="btn btn-block" data-a="guide">${icon('file', 16)} Hướng dẫn tạo Shortcut</button>
      <button class="btn btn-block" data-a="rename">${icon('edit', 16)} Đổi tên</button>
      <button class="btn btn-block" data-a="dup">${icon('copy', 16)} Nhân bản</button>
      <button class="btn btn-block btn-danger" data-a="del">${icon('trash', 16)} Xoá</button>
    </div>`,
    onMount: (scrim, close) => {
      scrim.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-a]');
        if (!btn) return;
        const action = btn.dataset.a;
        close();
        if (action === 'open') location.hash = `#/automation/${encodeURIComponent(id)}`;
        if (action === 'guide') openGuide(id);
        if (action === 'rename') renameSheet(wf);
        if (action === 'dup') {
          duplicateWorkflow(id);
          toast('Đã nhân bản workflow');
          renderList();
        }
        if (action === 'del') {
          confirmSheet({
            title: 'Xoá workflow?',
            message: `“${wf.title}” sẽ bị xoá.`,
            confirmLabel: 'Xoá',
            danger: true,
            onConfirm: () => {
              deleteWorkflow(id);
              toast('Đã xoá workflow');
              renderList();
            },
          });
        }
      });
    },
  });
}

function openRunGuide(wf) {
  const steps = (wf.blocks || []).filter(b => b.platform === 'shortcuts');
  const url = `shortcuts://run-shortcut?name=${encodeURIComponent(wf.title)}`;
  openSheet({
    title: 'Cách chạy trên iPhone',
    body: `
      <ol class="muted" style="font-size:13.5px;line-height:1.7;padding-left:18px;margin:0">
        <li>Mở ứng dụng <b>Shortcuts</b> và tạo Shortcut tên <b>${esc(wf.title)}</b>.</li>
        <li>Thêm lần lượt ${steps.length} hành động theo danh sách bên dưới.</li>
        <li>Quay lại Smart Hub, mở <b>Shortcut</b> → thêm mục mới với đúng tên đó.</li>
        <li>Bấm <b>Chạy</b>: Smart Hub mở <span class="mono">shortcuts://run-shortcut</span>.</li>
        <li>Muốn tự chạy theo giờ: Shortcuts → Automation → Time of Day → Repeat Daily.</li>
      </ol>
      <div class="divider"></div>
      <div class="label">Các bước cần Apple Shortcuts</div>
      <div class="stack" style="gap:7px;margin-top:7px">
        ${steps.map((b, i) => `<div class="card tight"><div class="row" style="gap:8px">
          <span class="badge badge-shortcuts">${esc(KIND_META[b.kind]?.label || b.kind)}</span>
          <span class="grow" style="font-size:13.5px;font-weight:570">${i + 1}. ${esc(b.title)}</span></div></div>`).join('')
        || '<p class="muted tiny">Workflow này không có bước nào cần Shortcuts.</p>'}
      </div>
      <div class="mono" style="margin-top:12px;padding:10px 12px;border-radius:12px;background:var(--bg-input);border:1px solid var(--stroke);word-break:break-all">${esc(url)}</div>
    `,
    actions: [
      { label: 'Đóng', variant: 'btn-ghost' },
      { label: 'Sao chép liên kết', icon: 'copy', onClick: () => copyText(url) },
    ],
  });
}
