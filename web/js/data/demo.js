/**
 * Dữ liệu demo cho Phase 1.
 * Tất cả dữ liệu nằm trên thiết bị (localStorage) — không có server, không có
 * tài khoản. Người dùng có thể xoá toàn bộ trong tab Hồ sơ.
 */

export const DEMO_PROMPTS = [
  {
    icon: 'battery',
    label: 'Khi pin dưới 20%, nhắc tôi bật chế độ tiết kiệm pin.',
    short: 'Pin yếu → nhắc tiết kiệm pin',
  },
  {
    icon: 'sun',
    label: 'Mỗi sáng lúc 7h, tổng hợp lịch trình hôm nay.',
    short: '7:00 → tổng hợp lịch trình',
  },
  {
    icon: 'moon',
    label: 'Khi tôi chuẩn bị đi ngủ, tổng kết công việc trong ngày.',
    short: 'Trước khi ngủ → tổng kết ngày',
  },
  {
    icon: 'globe',
    label: 'Tạo Shortcut mở 3 website tôi thường dùng.',
    short: 'Mở nhanh 3 website',
  },
  {
    icon: 'clipboard',
    label: 'Khi tôi sao chép văn bản tiếng Anh, hỗ trợ dịch sang tiếng Việt.',
    short: 'Sao chép → dịch sang tiếng Việt',
  },
  {
    icon: 'shield',
    label: 'Đọc toàn bộ thông báo của tôi và tự động trả lời tin nhắn.',
    short: 'Yêu cầu không khả thi (demo)',
    warn: true,
  },
];

export const DEMO_WORKFLOWS = [
  {
    id: 'wf-morning',
    title: 'Tóm tắt lịch trình buổi sáng',
    description: 'Mỗi ngày lúc 7:00, lấy lịch và công việc hôm nay rồi tạo bản tổng hợp.',
    source: 'demo',
    createdAt: '2026-01-10T07:00:00.000Z',
    confidence: 0.76,
    prompt: 'Mỗi sáng lúc 7h, tổng hợp lịch trình hôm nay.',
    blocks: [
      { kind: 'trigger', title: 'Đến 07:00 hằng ngày', detail: 'Personal Automation “Time of Day”.', platform: 'shortcuts', requires: 'shortcut' },
      { kind: 'action', title: 'Lấy sự kiện lịch hôm nay', detail: 'Hành động “Find Calendar Events”, cần quyền Lịch.', platform: 'shortcuts', requires: 'permission' },
      { kind: 'ai', title: 'AI tóm tắt nội dung', detail: 'Gọi backend Smart Hub với provider AI đã cấu hình.', platform: 'api', requires: 'api-key' },
      { kind: 'output', title: 'Hiển thị kết quả AI', detail: 'Show Result / Quick Look.', platform: 'shortcuts', requires: 'shortcut' },
    ],
  },
  {
    id: 'wf-battery',
    title: 'Nhắc khi pin yếu',
    description: 'Khi pin xuống dưới 20%, hiển thị lời nhắc tiết kiệm pin.',
    source: 'demo',
    createdAt: '2026-01-11T08:00:00.000Z',
    confidence: 0.85,
    prompt: 'Khi pin dưới 20%, nhắc tôi bật chế độ tiết kiệm pin.',
    blocks: [
      { kind: 'trigger', title: 'Mức pin giảm xuống dưới 20%', detail: 'Personal Automation “Battery Level”.', platform: 'shortcuts', requires: 'shortcut' },
      { kind: 'condition', title: 'Điều kiện: pin ≤ 20%', detail: 'Khối “If” trước hành động chính.', platform: 'shortcuts', requires: 'shortcut' },
      { kind: 'action', title: 'Hiển thị thông báo / lời nhắc', detail: '“Show Notification” với nội dung gợi ý.', platform: 'shortcuts', requires: 'permission' },
      { kind: 'action', title: 'Bật chế độ tiết kiệm pin', detail: '“Set Low Power Mode” (iOS 17+).', platform: 'shortcuts', requires: 'shortcut' },
      { kind: 'output', title: 'Hiển thị kết quả', detail: 'Quick Look.', platform: 'shortcuts', requires: 'shortcut' },
    ],
  },
  {
    id: 'wf-translate',
    title: 'Dịch văn bản được chia sẻ',
    description: 'Chia sẻ văn bản sang Shortcut để dịch sang tiếng Việt.',
    source: 'demo',
    createdAt: '2026-01-12T11:00:00.000Z',
    confidence: 0.7,
    prompt: 'Khi tôi sao chép văn bản tiếng Anh, hỗ trợ dịch sang tiếng Việt.',
    blocks: [
      { kind: 'trigger', title: 'Đọc clipboard khi người dùng chủ động chạy', detail: 'iOS luôn hiển thị thông báo truy cập clipboard.', platform: 'shortcuts', requires: 'permission' },
      { kind: 'condition', title: 'Điều kiện: ngôn ngữ của nội dung', detail: '“Detect Language” hoặc để AI trả về bản gốc khi không chắc.', platform: 'api', requires: 'api-key' },
      { kind: 'ai', title: 'Dịch nội dung sang tiếng Việt', detail: '“Translate Text” của iOS hoặc gọi AI.', platform: 'shortcuts', requires: 'shortcut' },
      { kind: 'output', title: 'Hiển thị kết quả AI', detail: 'Show Result, rồi Copy to Clipboard.', platform: 'shortcuts', requires: 'shortcut' },
    ],
  },
];

export const DEMO_SHORTCUTS = [
  {
    id: 'sc-morning',
    name: 'Bắt đầu ngày mới',
    description: 'Mở lịch, thời tiết và danh sách việc cần làm trong một lần chạy.',
    category: 'Daily Routine',
    favorite: true,
    shortcutName: 'Bắt đầu ngày mới',
    runUrl: '',
    createdAt: '2026-01-12T07:00:00.000Z',
  },
  {
    id: 'sc-focus',
    name: 'Bật chế độ tập trung',
    description: 'Bật Focus và mở danh sách công việc ưu tiên.',
    category: 'Productivity',
    favorite: true,
    shortcutName: 'Bật chế độ tập trung',
    runUrl: '',
    createdAt: '2026-01-13T09:00:00.000Z',
  },
  {
    id: 'sc-translate',
    name: 'Dịch nhanh',
    description: 'Nhận văn bản từ Share Sheet rồi dịch sang tiếng Việt.',
    category: 'AI Tools',
    favorite: false,
    shortcutName: 'Dịch nhanh',
    runUrl: '',
    createdAt: '2026-01-14T12:00:00.000Z',
  },
  {
    id: 'sc-reading',
    name: 'Lưu để đọc sau',
    description: 'Nhận URL được chia sẻ và thêm vào danh sách đọc.',
    category: 'Productivity',
    favorite: false,
    shortcutName: 'Lưu để đọc sau',
    runUrl: '',
    createdAt: '2026-01-15T14:30:00.000Z',
  },
  {
    id: 'sc-winddown',
    name: 'Chuẩn bị đi ngủ',
    description: 'Bật Sleep Focus và mở checklist buổi tối.',
    category: 'Daily Routine',
    favorite: true,
    shortcutName: 'Chuẩn bị đi ngủ',
    runUrl: '',
    createdAt: '2026-01-16T21:00:00.000Z',
  },
];

/** Danh sách tính năng và trạng thái thật của từng tính năng trong Phase 1. */
export const FEATURE_STATUS = [
  { group: 'Hoạt động đầy đủ (không cần server)', items: [
    'Dashboard: lời chào theo giờ, đồng hồ, ngày tháng, công việc, hoạt động gần đây.',
    'AI Action Composer: phân tích câu lệnh, chia bước, gắn nhãn nền tảng thực thi, chỉnh sửa block.',
    'Lưu / mở lại / xoá workflow trong thư viện cá nhân.',
    'My Shortcuts: thêm, sửa, xoá, phân loại, yêu thích, tìm kiếm.',
    'Mở Shortcut đã cài bằng URL scheme shortcuts://run-shortcut.',
    'Sao chép hướng dẫn tạo Shortcut, xuất JSON dự phòng.',
    'Dark / Light mode, lưu lựa chọn trên thiết bị.',
    'Cài lên màn hình chính (PWA), giao diện toàn màn hình.',
  ]},
  { group: 'Hoạt động nhưng phụ thuộc dữ liệu bên ngoài', items: [
    'Widget thời tiết: gọi Open-Meteo (miễn phí, không cần key). Cần mạng và quyền vị trí; nếu không có thì hiển thị dữ liệu demo có ghi rõ.',
    'Nút “Chạy” Shortcut chỉ hoạt động khi bạn đã tạo Shortcut cùng tên trên iPhone.',
  ]},
  { group: 'Chưa có trong Phase 1 (không hiển thị nút giả)', items: [
    'Kết nối AI provider thật qua backend (OpenAI / Anthropic / Gemini) — Phase 2.',
    'Personal Automation nâng cao và webhook n8n — Phase 2.',
    'Clipboard AI, Secret Vault, QR mã hoá — Phase 3.',
    'Widget Builder kéo thả, offline đầy đủ — Phase 4.',
  ]},
];
