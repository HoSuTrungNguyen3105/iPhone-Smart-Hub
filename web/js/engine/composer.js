/**
 * AI Action Composer — bộ lập kế hoạch chạy trên thiết bị.
 *
 * Đầu vào : câu lệnh tiếng Việt (hoặc tiếng Anh đơn giản).
 * Đầu ra  : "plan" gồm các block tuần tự, mức tin cậy, ghi chú giới hạn
 *           và hướng dẫn tạo Shortcut tương ứng.
 *
 * Toàn bộ phân tích chạy cục bộ bằng luật nên: không cần API key, không gửi
 * dữ liệu ra ngoài, hoạt động offline và cho kết quả lặp lại được.
 * Khi backend có AI provider, phần diễn giải câu lệnh có thể chuyển sang
 * chế độ "server" (xem server/app/ai.py) nhưng kết quả vẫn được kiểm tra
 * lại bằng đúng bộ luật này trước khi hiển thị.
 */
import {
  TRIGGERS, CONDITIONS, ACTIONS, BLOCKERS, KIND, PLATFORM,
  stripDiacritics,
} from './intents.js';

const KIND_ORDER = {
  [KIND.TRIGGER]: 0,
  [KIND.CONDITION]: 1,
  [KIND.ACTION]: 2,
  [KIND.AI]: 3,
  [KIND.OUTPUT]: 4,
  [KIND.UNSUPPORTED]: 5,
};

/** Bỏ dấu + viết thường để so khớp linh hoạt ("pin yếu" ≈ "pin yeu"). */
export function normalize(text = '') {
  return stripDiacritics(String(text)).toLowerCase().replace(/\s+/g, ' ').trim();
}

/* ------------------------------- Trích xuất ------------------------------- */

/** Đọc mốc giờ: "7h", "7 giờ", "19:30", "7 gio sang", "mỗi tối". */
export function extractTime(text) {
  const t = normalize(text);
  let hour = null;
  let minute = 0;

  const colon = t.match(/\b(\d{1,2})\s*[:hg]\s*(\d{2})\b/);
  if (colon) { hour = Number(colon[1]); minute = Number(colon[2]); }

  if (hour === null) {
    const h = t.match(/\b(\d{1,2})\s*(?:h|gio)\b/);
    if (h) hour = Number(h[1]);
  }

  const pm = /(buoi chieu|chieu nay|vao chieu|moi chieu|buoi toi|toi nay|vao toi|moi toi|dem nay|chieu toi)/.test(t);
  const am = /(buoi sang|sang som|sang nay|vao sang|moi sang)/.test(t);

  if (hour !== null) {
    if (pm && hour < 12) hour += 12;
    if (am && hour === 12) hour = 0;
  } else if (/moi sang|buoi sang|sang som/.test(t)) hour = 7;
  else if (/buoi trua|giua ngay/.test(t)) hour = 12;
  else if (/buoi chieu/.test(t)) hour = 15;
  else if (/buoi toi|moi toi/.test(t)) hour = 20;
  else if (/di ngu|truoc khi ngu|gio ngu|wind down/.test(t)) hour = 22;

  if (hour === null || Number.isNaN(hour)) return null;
  hour = Math.min(23, Math.max(0, hour));
  return {
    hour, minute,
    label: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  };
}

/** Ngưỡng pin: "dưới 20%" → 20; "pin yếu" → null (dùng mặc định). */
export function extractBattery(text) {
  const t = normalize(text);
  const m = t.match(/(\d{1,3})\s*%/);
  if (m) return Math.min(100, Number(m[1]));
  const w = t.match(/(?:duoi|thap hon)\s*(\d{1,3})/);
  return w ? Math.min(100, Number(w[1])) : null;
}

/** Số mục cần mở: "mở 3 website" → 3. */
export function extractCount(text) {
  const t = normalize(text);
  const digits = t.match(/(\d{1,2})\s*(?:website|trang|web|link|url)/);
  if (digits) return Number(digits[1]);
  const words = { mot: 1, hai: 2, ba: 3, bon: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, muoi: 10 };
  const w = t.match(/(mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\s*(?:website|trang|web|link)/);
  return w ? words[w[1]] : null;
}

/** Gom URL / domain người dùng nêu trong câu. */
export function extractSites(text) {
  const found = String(text).match(/\b((?:https?:\/\/)?(?:[a-z0-9-]+\.)+(?:com|vn|net|org|io|dev|app|co|edu|gov|me|ai)(?:\/[^\s,;)]*)?)/gi) || [];
  return [...new Set(found.map(s => s.replace(/^https?:\/\//, '').replace(/\/+$/, '')))].slice(0, 6);
}

function firstMatch(rule, text) {
  const m = text.match(rule.reAscii);
  if (m) return m;
  return text.match(rule.re);
}

/* --------------------------------- Lập kế hoạch --------------------------- */

/**
 * Lập kế hoạch workflow từ câu lệnh tự nhiên.
 * @param {string} prompt câu lệnh người dùng
 * @returns {object} plan
 */
export function compose(prompt) {
  const raw = String(prompt || '').trim();
  const text = normalize(raw);

  if (raw.length < 8) {
    return {
      ok: false,
      reason: 'too-short',
      message: 'Hãy mô tả cụ thể hơn, ví dụ: “Khi pin dưới 20%, nhắc tôi bật chế độ tiết kiệm pin.”',
      blocks: [], confidence: 0, tags: [], notes: [], title: '',
    };
  }

  const time = extractTime(raw);
  const battery = extractBattery(raw);
  const count = extractCount(raw);
  const sites = extractSites(raw);
  const ctx = { text, time, battery, count, sites };

  // 1) Yêu cầu bất khả thi — phải nói thẳng, không dựng UI giả.
  const blocked = [];
  for (const rule of BLOCKERS) {
    const m = firstMatch(rule, text);
    if (m) blocked.push({ at: m.index ?? 0, rule });
  }

  // 2) Thu thập block từ ba nhóm luật.
  const collected = [];
  const pushRules = (rules, bucket) => {
    for (const rule of rules) {
      const m = firstMatch(rule, text);
      if (!m) continue;
      collected.push({ at: m.index ?? 0, bucket, ruleId: rule.id, block: rule.build(ctx) });
    }
  };
  pushRules(TRIGGERS, 'trigger');
  pushRules(CONDITIONS, 'condition');
  pushRules(ACTIONS, 'action');

  // 3) Bỏ trùng theo ruleId, giữ lần xuất hiện đầu tiên trong câu.
  const seen = new Set();
  const unique = [];
  for (const item of collected.sort((a, b) => a.at - b.at)) {
    if (seen.has(item.ruleId)) continue;
    seen.add(item.ruleId);
    unique.push(item);
  }

  // 4) Giới hạn số block để bản xem trước còn đọc được trên iPhone.
  const kept = [];
  const perBucket = { trigger: 2, condition: 2, action: 5 };
  const used = { trigger: 0, condition: 0, action: 0 };
  for (const item of unique) {
    if (used[item.bucket] >= perBucket[item.bucket]) continue;
    used[item.bucket] += 1;
    kept.push(item);
  }

  let blocks = kept.map(({ ruleId, block }) => ({ ...block, ruleId, id: `${ruleId}` }));

  // Nếu đã có một bước AI cụ thể (dịch / tóm tắt / webhook) thì bỏ bước AI chung chung.
  if (blocks.some(b => b.kind === KIND.AI && b.ruleId !== 'ai-write')) {
    blocks = blocks.filter(b => b.ruleId !== 'ai-write');
  }

  // 5) Block không khả thi đặt ở cuối, kèm phương án thay thế.
  for (const { rule } of blocked.slice(0, 3)) {
    blocks.push({
      kind: KIND.UNSUPPORTED,
      title: `Không khả thi: ${rule.title}`,
      detail: rule.reason,
      platform: PLATFORM.UNSUPPORTED,
      requires: 'unsupported',
      alternative: { title: 'Cách thay thế khả thi', detail: rule.alternative, platform: rule.alternativePlatform },
      ruleId: `blocker-${rule.id}`,
      id: `blocker-${rule.id}`,
    });
  }

  const hasRealTrigger = blocks.some(b => b.kind === KIND.TRIGGER);

  // 6) Không có sự kiện kích hoạt → bắt đầu bằng thao tác chạy tay.
  if (!hasRealTrigger && blocks.length) {
    blocks.unshift({
      kind: KIND.TRIGGER,
      title: 'Người dùng chạy Shortcut bằng tay',
      detail: 'Câu lệnh chưa nêu sự kiện kích hoạt nên điểm bắt đầu an toàn nhất là bạn chủ động chạy Shortcut từ ứng dụng Shortcuts, widget hoặc Control Center.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
      assumed: true,
      ruleId: 'trigger-default',
      id: 'trigger-default',
    });
  }

  // 7) Luôn kết thúc bằng bước hiển thị kết quả.
  if (blocks.length && !blocks.some(b => b.kind === KIND.OUTPUT)) {
    const hasAi = blocks.some(b => b.kind === KIND.AI);
    blocks.push({
      kind: KIND.OUTPUT,
      title: hasAi ? 'Hiển thị kết quả AI' : 'Hiển thị kết quả',
      detail: hasAi
        ? 'Dùng “Show Result” hoặc Quick Look để đọc bản tóm tắt ngay sau khi chạy, rồi lưu lại nếu cần.'
        : 'Dùng Quick Look / Show Result, hoặc lưu kết quả vào Ghi chú để xem lại sau.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
      assumed: true,
      ruleId: 'output-final',
      id: 'output-final',
    });
  }

  blocks = blocks
    .map((b, i) => ({ ...b, _i: i }))
    .sort((a, b) => (KIND_ORDER[a.kind] - KIND_ORDER[b.kind]) || (a._i - b._i))
    .map(({ _i, ...b }) => b);

  const counts = blocks.reduce((acc, b) => {
    acc[b.requires] = (acc[b.requires] || 0) + 1;
    return acc;
  }, {});

  const matchedCore = blocks.filter(b => !b.assumed && b.kind !== KIND.UNSUPPORTED).length;
  const rawConfidence = 0.4 + matchedCore * 0.1
    + (time ? 0.06 : 0) + (battery ? 0.05 : 0) + (sites.length ? 0.05 : 0)
    - (blocked.length ? 0.18 : 0);
  const confidence = Math.max(0.3, Math.min(0.96, rawConfidence));

  const plan = {
    ok: blocks.length > 0,
    reason: blocks.length ? 'ok' : 'unknown',
    message: blocks.length
      ? null
      : 'Chưa nhận diện được hành động nào. Hãy nêu rõ sự kiện kích hoạt và việc cần làm, ví dụ: “Mỗi sáng lúc 7h, tổng hợp lịch trình hôm nay”.',
    prompt: raw,
    blocks,
    counts,
    confidence: Number(confidence.toFixed(2)),
    tags: [...new Set(blocks.map(b => b.platform))],
    notes: [],
    engine: 'local-rules',
    createdAt: new Date().toISOString(),
  };
  plan.title = buildTitle({ raw, text, blocks, time, battery, sites, count });
  plan.notes = buildNotes({ blocks, counts, time, battery, blocked });
  return plan;
}

function buildTitle({ raw, text, blocks, time, battery, sites, count }) {
  if (battery !== null || /pin (yeu|thap)/.test(text)) {
    return `Pin dưới ${battery ?? 20}% · nhắc nhở & xử lý`;
  }
  if (sites.length) return `Mở nhanh ${sites.length} website thường dùng`;
  if (count) return `Mở nhanh ${count} website thường dùng`;

  const real = blocks.filter(b => !b.assumed && b.kind !== KIND.UNSUPPORTED);
  const core = real.filter(b => b.kind === KIND.ACTION || b.kind === KIND.AI);
  const trigger = real.find(b => b.kind === KIND.TRIGGER);

  const clean = (s) => {
    const stripped = s.replace(/^(AI|Lấy|Đọc|Mở|Hiển thị|Gửi|Trích xuất|Bật|Tạo|Điều khiển|Phát|Soạn|Khởi động|Chụp|Tra cứu|Lưu)\s+/i, '');
    return stripped.charAt(0).toLowerCase() + stripped.slice(1);
  };

  if (time && /moi ngay|hang ngay|moi sang|moi toi/.test(text)) {
    const lead = core[0] ? clean(core[0].title) : 'quy trình';
    return `${time.label} · ${lead.charAt(0).toUpperCase()}${lead.slice(1)}`;
  }
  if (trigger?.id === 'sleep' || /di ngu|truoc khi ngu/.test(text)) {
    return 'Chuẩn bị đi ngủ · tổng kết trong ngày';
  }
  if (core.length) {
    const parts = core.map(b => clean(b.title)).join(' + ');
    const short = parts.length > 46 ? `${parts.slice(0, 44).trim()}…` : parts;
    return `${short.charAt(0).toUpperCase()}${short.slice(1)}`;
  }
  const words = raw.split(/\s+/).slice(0, 8).join(' ');
  return words.length < raw.length ? `${words}…` : words;
}

function buildNotes({ blocks, counts, time, battery, blocked }) {
  const notes = [];
  if (counts.shortcut) {
    notes.push('Các bước gắn nhãn “Apple Shortcuts” chỉ chạy được trong ứng dụng Shortcuts. Website không thể tự cài Shortcut — bạn tạo và xác nhận một lần.');
  }
  if (counts['api-key']) {
    notes.push('Bước AI/API cần backend Smart Hub có API key. Không đặt API key trong Shortcut hay trong mã frontend.');
  }
  if (counts.permission) {
    notes.push('Một số bước cần quyền hệ thống (Lịch, Ảnh, Clipboard, Vị trí). iOS sẽ hỏi ở lần chạy đầu tiên.');
  }
  if (blocked.length) {
    notes.push('Phần “Không khả thi” được tách riêng kèm phương án thay thế — bạn có thể xoá block đó trước khi lưu.');
  }
  if (time) notes.push(`Mốc giờ đọc được: ${time.label}. Kiểm tra lại trong Personal Automation vì giờ hệ thống có thể khác nhau theo múi giờ.`);
  if (battery) notes.push(`Ngưỡng pin đọc được: ${battery}%. Automation “Battery Level” chỉ kích hoạt một lần mỗi khi vượt ngưỡng.`);
  if (blocks.some(b => b.kind === KIND.TRIGGER && b.assumed)) {
    notes.push('Bạn chưa nêu sự kiện kích hoạt nên quy trình bắt đầu bằng thao tác chạy tay.');
  }
  return notes;
}

/* ------------------------------ Xuất hướng dẫn --------------------------- */

const KIND_LABEL = {
  trigger: 'KÍCH HOẠT',
  condition: 'ĐIỀU KIỆN',
  action: 'HÀNH ĐỘNG',
  ai: 'AI',
  output: 'KẾT QUẢ',
  unsupported: 'KHÔNG KHẢ THI',
};

/** Hướng dẫn dạng văn bản thuần để dán vào Ghi chú. */
export function toInstructions(plan) {
  const lines = [`SHORTCUT: ${plan.title}`, 'Ứng dụng: Shortcuts (Apple) — tạo một lần rồi tái sử dụng.', ''];
  const runnable = plan.blocks.filter(b => b.kind !== KIND.UNSUPPORTED);
  runnable.forEach((b, i) => {
    lines.push(`${i + 1}. [${KIND_LABEL[b.kind] || 'BƯỚC'}] ${b.title}`);
    lines.push(`   → ${b.detail}`);
    if (b.platform === PLATFORM.WEB) lines.push('   → Chạy trực tiếp trong Smart Hub.');
    if (b.platform === PLATFORM.API) lines.push('   → Cần URL backend + API key cấu hình trên server (không đặt trong Shortcut).');
  });

  const blocked = plan.blocks.filter(b => b.kind === KIND.UNSUPPORTED);
  if (blocked.length) {
    lines.push('', 'KHÔNG THỂ THỰC HIỆN TRÊN WEB/IOS:');
    for (const b of blocked) {
      lines.push(`- ${b.title.replace('Không khả thi: ', '')}`);
      lines.push(`  Lý do: ${b.detail}`);
      if (b.alternative) lines.push(`  Thay thế: ${b.alternative.detail}`);
    }
  }

  if (plan.blocks.some(b => b.kind === KIND.TRIGGER && /hằng ngày|Wind Down/i.test(b.title))) {
    lines.push(
      '',
      'TỰ ĐỘNG CHẠY:',
      '- Mở Shortcuts → tab Automation → New Automation → chọn sự kiện ở bước 1.',
      '- Với Time of Day: bật Repeat Daily và tắt “Ask Before Running” nếu muốn chạy ngay.',
      '- Với Battery Level / Sleep: chọn ngưỡng và xác nhận một lần.',
    );
  }
  lines.push('', `Độ tin cậy của bản phân tích: ${Math.round(plan.confidence * 100)}%. Trình tạo: ${plan.engine}.`);
  return lines.join('\n');
}

/** Dựng tham số để mở Shortcut đã cài qua URL scheme. */
export function buildRunUrl(shortcutName, input) {
  const name = String(shortcutName || '').trim();
  if (!name) return null;
  let url = `shortcuts://run-shortcut?name=${encodeURIComponent(name)}`;
  if (input) url += `&input=text&text=${encodeURIComponent(String(input).slice(0, 800))}`;
  return url;
}

export { PLATFORM, KIND };
export { PLATFORM_LABEL, REQUIRE_LABEL } from './intents.js';
