/**
 * AI Action Composer — nhập câu lệnh tự nhiên → bản xem trước workflow.
 *
 * Bộ phân tích chạy trên thiết bị (engine/composer.js) nên hoạt động offline.
 * Người dùng có thể sửa từng bước, đổi thứ tự, xoá, đặt tên rồi lưu vào thư
 * viện. Không có "nút AI" nào gọi mạng trong Phase 1 — và điều đó được ghi rõ.
 */
import { compose, toInstructions } from '../engine/composer.js';
import { addWorkflow } from '../store.js';
import {
  icon, esc, $, $$, toast, openSheet, copyText,
  renderBlocks, KIND_META, PLATFORM_META,
} from '../lib/ui.js';
import { DEMO_PROMPTS } from '../data/demo.js';

let draft = null;          // plan hiện tại
let draftTitle = '';
let rootEl = null;
let lastRun = null;        // { title, at }

const KINDS = ['trigger', 'condition', 'action', 'ai', 'output'];

export function mount(root) {
  rootEl = root;
  root.innerHTML = `
    <header class="page-head">
      <div class="grow">
        <h1 class="page-title">AI Composer</h1>
        <p class="page-sub">Mô tả việc bạn muốn tự động hoá bằng tiếng Việt. Smart Hub sẽ chia thành các bước và chỉ rõ bước nào cần Apple Shortcuts.</p>
      </div>
    </header>

    <section class="card">
      <div class="compose-box">
        <label class="label" for="prompt">Câu lệnh của bạn</label>
        <textarea id="prompt" class="textarea" maxlength="600"
          placeholder="Ví dụ: Khi pin dưới 20%, nhắc tôi bật chế độ tiết kiệm pin."
          aria-describedby="prompt-hint"></textarea>
        <div class="compose-actions">
          <button class="btn btn-primary grow" data-compose>
            ${icon('sparkles', 17)} Phân tích câu lệnh
          </button>
          <button class="btn-icon" data-clear aria-label="Xoá nội dung">${icon('close', 16)}</button>
        </div>
        <p id="prompt-hint" class="hint" style="margin-top:8px">
          Phân tích chạy ngay trên thiết bị — câu lệnh không được gửi tới máy chủ nào.
        </p>
      </div>
      <div class="divider"></div>
      <div class="label" style="margin-bottom:8px">Thử nhanh một ví dụ</div>
      <div class="example-list">
        ${DEMO_PROMPTS.map((p, i) => `
          <button class="example-btn" data-example="${i}">
            ${icon(p.icon, 14)} ${esc(p.label)}
            ${p.warn ? '<span class="badge badge-unsupported" style="margin-left:4px">demo giới hạn</span>' : ''}
          </button>`).join('')}
      </div>
    </section>

    <div id="composer-result" style="margin-top:16px"></div>

    <section class="card" style="margin-top:16px">
      <div class="card-head">
        <span class="card-icon">${icon('info', 17)}</span>
        <h2 class="grow">Cách hoạt động</h2>
      </div>
      <ol class="muted" style="font-size:13.5px;line-height:1.7;padding-left:18px;margin:0">
        <li>Câu lệnh được tách thành sự kiện kích hoạt, điều kiện và hành động.</li>
        <li>Mỗi bước được gắn nhãn: Web App · Apple Shortcuts · API · Không khả thi.</li>
        <li>Bạn sửa, sắp xếp lại, rồi lưu vào thư viện workflow.</li>
        <li>Smart Hub xuất hướng dẫn tạo Shortcut và liên kết <span class="mono">shortcuts://run-shortcut</span> nếu Shortcut đã tồn tại.</li>
      </ol>
      <div class="warn-box" style="margin-top:12px">
        ${icon('info', 16)}
        <span>Website không thể tự cài Shortcut hay chạy nền. Bước nào cần quyền hệ thống đều được ghi rõ để bạn chủ động cấp quyền trên iPhone.</span>
      </div>
    </section>
  `;

  const input = $('#prompt', root);
  input.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); runCompose(); }
  });

  root.addEventListener('click', onClick);
  renderResult();

  return () => { rootEl = null; };
}

function onClick(event) {
  const example = event.target.closest('[data-example]');
  if (example) {
    const prompt = DEMO_PROMPTS[Number(example.dataset.example)];
    const input = $('#prompt', rootEl);
    if (input) { input.value = prompt.label; input.focus(); }
    runCompose();
    return;
  }
  if (event.target.closest('[data-compose]')) { runCompose(); return; }
  if (event.target.closest('[data-save]')) { if (draft) saveWorkflow(); return; }
  if (event.target.closest('[data-steps]')) { if (draft) showInstructions(); return; }
  if (event.target.closest('[data-copy-steps]')) { if (draft) copyText(toInstructions(draft)); return; }
  if (event.target.closest('[data-add-block]')) { if (draft) addBlockSheet(); return; }
  if (event.target.closest('[data-clear]')) {
    const input = $('#prompt', rootEl);
    if (input) input.value = '';
    draft = null;
    draftTitle = '';
    renderResult();
    input?.focus();
    return;
  }
}

function runCompose() {
  const input = $('#prompt', rootEl);
  const prompt = input?.value || '';
  const plan = compose(prompt);
  if (!plan.ok) {
    draft = null;
    toast(plan.message || 'Chưa phân tích được câu lệnh.', 'err');
    renderResult({ error: plan.message });
    return;
  }
  draft = plan;
  draftTitle = plan.title;
  renderResult();
  $('#composer-result', rootEl)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderResult({ error } = {}) {
  const host = $('#composer-result', rootEl);
  if (!host) return;

  if (error) {
    host.innerHTML = `
      <div class="card">
        <div class="warn-box">${icon('info', 16)}<span>${esc(error)}</span></div>
        <div class="label" style="margin-top:14px">Gợi ý cấu trúc câu lệnh</div>
        <pre class="steps">[Khi nào] + [Làm gì]
Ví dụ:
• Mỗi sáng lúc 7h, tổng hợp lịch trình hôm nay.
• Khi pin dưới 20%, nhắc tôi bật chế độ tiết kiệm pin.
• Khi tôi chuẩn bị đi ngủ, tổng kết công việc trong ngày.</pre>
      </div>`;
    return;
  }

  if (!draft) {
    host.innerHTML = '';
    return;
  }

  const counts = draft.counts || {};
  const confidence = Math.round((draft.confidence || 0) * 100);

  host.innerHTML = `
    <section class="card">
      <div class="result-head">
        <div class="grow">
          <div class="badge badge-web" style="margin-bottom:6px">Bản xem trước</div>
          <h2 style="font-size:18px;line-height:1.3">${esc(draftTitle)}</h2>
          <p class="tiny" style="margin-top:3px">${draft.blocks.length} bước · ${esc(draft.engine || 'local-rules')}</p>
        </div>
      </div>

      <div class="confidence">
        <div class="row" style="justify-content:space-between">
          <span class="tiny">Độ tin cậy phân tích</span>
          <span class="tiny" style="font-weight:650">${confidence}%</span>
        </div>
        <div class="bar"><div style="width:${confidence}%"></div></div>
      </div>

      <div class="summary-row">
        ${counts.shortcut ? `<span class="pill">${icon('bolt', 13)} ${counts.shortcut} bước Shortcuts</span>` : ''}
        ${counts.permission ? `<span class="pill">${icon('shield', 13)} ${counts.permission} bước cần quyền</span>` : ''}
        ${counts['api-key'] ? `<span class="pill">${icon('sparkles', 13)} ${counts['api-key']} bước AI/API</span>` : ''}
        ${counts.unsupported ? `<span class="pill" style="color:var(--danger)">${icon('info', 13)} ${counts.unsupported} bước không khả thi</span>` : ''}
      </div>

      ${renderBlocks(draft.blocks, { tools: true })}

      ${draft.notes.length ? `
        <div class="warn-box" style="margin-top:12px">
          ${icon('info', 16)}
          <div class="stack" style="gap:5px">
            ${draft.notes.map(n => `<span>${esc(n)}</span>`).join('')}
          </div>
        </div>` : ''}

      <div class="label" style="margin-top:14px">Tên workflow</div>
      <input class="input" id="wf-title" value="${esc(draftTitle)}" maxlength="80" aria-label="Tên workflow" />
      <p class="hint" style="margin-top:5px">Tên này được lưu cùng workflow trong thư viện.</p>

      <div class="row" style="gap:8px;margin-top:14px">
        <button class="btn btn-primary grow" data-save>${icon('check', 17)} Lưu workflow</button>
        <button class="btn-icon" data-steps aria-label="Xem hướng dẫn tạo Shortcut">${icon('file', 17)}</button>
      </div>
      <div class="row" style="gap:8px;margin-top:8px">
        <button class="btn btn-sm grow" data-add-block>${icon('plus', 15)} Thêm bước</button>
        <button class="btn btn-sm grow" data-copy-steps>${icon('copy', 15)} Sao chép hướng dẫn</button>
      </div>
    </section>
  `;

  const titleInput = $('#wf-title', host);
  titleInput?.addEventListener('input', () => { draftTitle = titleInput.value; });

  $$('[data-block-up],[data-block-down],[data-block-edit],[data-block-remove]', host)
    .forEach((btn) => btn.addEventListener('click', onBlockTool));
}

function onBlockTool(event) {
  const up = event.target.closest('[data-block-up]');
  const down = event.target.closest('[data-block-down]');
  const edit = event.target.closest('[data-block-edit]');
  const remove = event.target.closest('[data-block-remove]');
  if (!draft) return;

  if (up) {
    const i = Number(up.dataset.blockUp);
    if (i <= 0 || i >= draft.blocks.length) return;
    [draft.blocks[i - 1], draft.blocks[i]] = [draft.blocks[i], draft.blocks[i - 1]];
    renderResult();
  } else if (down) {
    const i = Number(down.dataset.blockDown);
    if (i < 0 || i >= draft.blocks.length - 1) return;
    [draft.blocks[i + 1], draft.blocks[i]] = [draft.blocks[i], draft.blocks[i + 1]];
    renderResult();
  } else if (remove) {
    const i = Number(remove.dataset.blockRemove);
    if (i < 0 || i >= draft.blocks.length) return;
    const [removed] = draft.blocks.splice(i, 1);
    toast(`Đã xoá bước “${removed.title}”`);
    renderResult();
  } else if (edit) {
    const i = Number(edit.dataset.blockEdit);
    editBlockSheet(i);
  }
}

function editBlockSheet(index) {
  const block = draft.blocks[index];
  const platformOptions = Object.entries(PLATFORM_META)
    .map(([key, meta]) => `<option value="${key}" ${block.platform === key ? 'selected' : ''}>${esc(meta.label)}</option>`).join('');
  const kindOptions = KINDS.map(k => `<option value="${k}" ${block.kind === k ? 'selected' : ''}>${esc(KIND_META[k].label)}</option>`).join('');

  openSheet({
    title: `Sửa bước ${index + 1}`,
    body: `
      <div class="field"><label for="b-title">Tiêu đề</label>
        <input id="b-title" class="input" value="${esc(block.title)}" maxlength="90" /></div>
      <div class="field"><label for="b-detail">Chi tiết / cách thực hiện</label>
        <textarea id="b-detail" class="textarea" maxlength="400">${esc(block.detail)}</textarea></div>
      <div class="field"><label for="b-kind">Loại bước</label>
        <select id="b-kind" class="select">${kindOptions}</select></div>
      <div class="field"><label for="b-platform">Nền tảng thực thi</label>
        <select id="b-platform" class="select">${platformOptions}</select></div>
      <div class="info-box">${icon('info', 16)}<span>Nhãn nền tảng quyết định cảnh báo hiển thị cho người dùng. Đừng chọn “Web App” cho việc mà trình duyệt không làm được.</span></div>
    `,
    actions: [
      { label: 'Huỷ', variant: 'btn-ghost' },
      {
        label: 'Lưu thay đổi', variant: 'btn-primary', onClick: ({ close }) => {
          const sheet = $('#modal-root');
          const title = $('#b-title', sheet)?.value.trim();
          const detail = $('#b-detail', sheet)?.value.trim();
          if (!title) { toast('Tiêu đề không được để trống', 'err'); return; }
          draft.blocks[index] = {
            ...block,
            title,
            detail: detail || block.detail,
            kind: $('#b-kind', sheet)?.value || block.kind,
            platform: $('#b-platform', sheet)?.value || block.platform,
          };
          close();
          renderResult();
          toast('Đã cập nhật bước');
        }, keepOpen: true,
      },
    ],
  });
}

function addBlockSheet() {
  const kindOptions = KINDS.map(k => `<option value="${k}">${esc(KIND_META[k].label)}</option>`).join('');
  openSheet({
    title: 'Thêm bước thủ công',
    body: `
      <div class="field"><label for="n-title">Tiêu đề</label>
        <input id="n-title" class="input" placeholder="Mở ứng dụng Lịch" maxlength="90" /></div>
      <div class="field"><label for="n-detail">Chi tiết</label>
        <textarea id="n-detail" class="textarea" placeholder="Hành động cụ thể trong Shortcuts hoặc Web App…" maxlength="400"></textarea></div>
      <div class="field"><label for="n-kind">Loại bước</label><select id="n-kind" class="select">${kindOptions}</select></div>
      <div class="field"><label for="n-platform">Nền tảng</label>
        <select id="n-platform" class="select">
          <option value="shortcuts">Apple Shortcuts</option>
          <option value="web">Web App</option>
          <option value="api">API bên ngoài</option>
        </select></div>
    `,
    actions: [
      { label: 'Huỷ', variant: 'btn-ghost' },
      {
        label: 'Thêm bước', variant: 'btn-primary', onClick: ({ close }) => {
          const sheet = $('#modal-root');
          const title = $('#n-title', sheet)?.value.trim();
          if (!title) { toast('Cần nhập tiêu đề bước', 'err'); return; }
          draft.blocks.push({
            kind: $('#n-kind', sheet)?.value || 'action',
            title,
            detail: $('#n-detail', sheet)?.value.trim() || 'Bước do bạn thêm thủ công.',
            platform: $('#n-platform', sheet)?.value || 'shortcuts',
            requires: 'shortcut',
            id: `manual-${Date.now()}`,
          });
          close();
          renderResult();
          toast('Đã thêm bước');
        }, keepOpen: true,
      },
    ],
  });
}

function showInstructions() {
  const text = toInstructions(draft);
  openSheet({
    title: 'Hướng dẫn tạo Shortcut',
    body: `
      <pre class="steps" id="steps-text">${esc(text)}</pre>
      <div class="info-box">${icon('info', 16)}<span>Apple yêu cầu bạn xác nhận khi thêm Shortcut. Sao chép nội dung này, mở ứng dụng Shortcuts và tạo từng hành động theo thứ tự.</span></div>
    `,
    actions: [
      { label: 'Đóng', variant: 'btn-ghost' },
      { label: 'Sao chép', variant: 'btn-primary', icon: 'copy', onClick: () => copyText(text) },
    ],
  });
}

function saveWorkflow() {
  if (!draft) return;
  const title = ($('#wf-title', rootEl)?.value || draftTitle || '').trim();
  if (!title) { toast('Hãy đặt tên cho workflow', 'err'); return; }
  const saved = addWorkflow({ ...draft, title });
  toast(`Đã lưu “${saved.title}” vào thư viện`);
  draft = null;
  draftTitle = '';
  const input = $('#prompt', rootEl);
  if (input) input.value = '';
  renderResult();
  openSheet({
    title: 'Đã lưu workflow',
    body: `
      <p class="muted" style="font-size:14px">Workflow “${esc(saved.title)}” nằm trong thư viện. Bạn có thể mở lại, sửa hoặc xuất hướng dẫn bất cứ lúc nào.</p>
      <div class="info-box">${icon('bolt', 16)}<span>Bước tiếp theo: tạo Shortcut trên iPhone theo hướng dẫn, rồi dùng URL Scheme để mở từ Smart Hub.</span></div>
    `,
    actions: [
      { label: 'Ở lại đây', variant: 'btn-ghost' },
      { label: 'Mở thư viện', variant: 'btn-primary', onClick: () => { location.hash = '#/automation'; } },
    ],
  });
}
