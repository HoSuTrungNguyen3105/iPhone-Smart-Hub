/**
 * Kho tri thức ý định (intent knowledge base) cho AI Action Composer.
 *
 * Bộ phân tích chạy hoàn toàn trên thiết bị:
 *  - không gửi câu lệnh của người dùng ra ngoài,
 *  - hoạt động offline,
 *  - kết quả xác định (cùng đầu vào → cùng đầu ra) nên kiểm thử được.
 *
 * Mỗi luật mô tả một hành động / sự kiện có thật của iOS và nền tảng chạy nó.
 * `match` là SOURCE của regex (chữ thường, tiếng Việt có dấu). Lúc nạp module
 * hệ thống tự sinh thêm biến thể không dấu cho người dùng gõ không dấu.
 */

export const PLATFORM = {
  WEB: 'web',
  SHORTCUTS: 'shortcuts',
  API: 'api',
  UNSUPPORTED: 'unsupported',
};

export const KIND = {
  TRIGGER: 'trigger',
  CONDITION: 'condition',
  ACTION: 'action',
  AI: 'ai',
  OUTPUT: 'output',
  UNSUPPORTED: 'unsupported',
};

/** Nền tảng thực thi → nhãn hiển thị. */
export const PLATFORM_LABEL = {
  web: 'Web App',
  shortcuts: 'Apple Shortcuts',
  api: 'API bên ngoài',
  unsupported: 'Không khả thi',
};

/** Yêu cầu đi kèm của một bước. */
export const REQUIRE_LABEL = {
  shortcut: 'Cần Apple Shortcuts',
  'api-key': 'Cần API key ở backend',
  permission: 'Cần cấp quyền',
  web: 'Web App xử lý trực tiếp',
  unsupported: 'Không khả thi trên nền Web',
};

export function stripDiacritics(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

/* ------------------------------------------------------------------ */
/* Sự kiện kích hoạt (trigger)                                         */
/* ------------------------------------------------------------------ */
export const TRIGGERS = [
  {
    id: 'time-daily',
    match: '(^|\\s)(moi|hang|hàng|hằng) (ngay|ngày|sang|sáng|trua|trưa|chieu|chiều|toi|tối)| luc | lúc | vao luc | vào lúc | (^| )\\d{1,2}(h|:| gio| giờ)',
    ascii: true,
    build: ({ time }) => ({
      kind: KIND.TRIGGER,
      title: time ? `Đến ${time.label} hằng ngày` : 'Đến khung giờ đã chọn hằng ngày',
      detail: 'Tạo Personal Automation “Time of Day” trong ứng dụng Shortcuts. iOS hỏi xác nhận trước khi chạy trừ khi bạn chọn “Run Immediately”.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'battery-low',
    match: 'pin (yeu|yếu|thap|thấp|duoi|dưới|het|hết)|duoi \\d{1,3} ?%|muc pin|mức pin|battery',
    build: ({ battery }) => ({
      kind: KIND.TRIGGER,
      title: `Mức pin giảm xuống dưới ${battery ?? 20}%`,
      detail: 'Dùng Personal Automation “Battery Level” trong Shortcuts — nơi duy nhất trên iOS được đọc mức pin khi ứng dụng không mở.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'sleep',
    match: 'di ngu|đi ngủ|chuan bi ngu|chuẩn bị ngủ|truoc khi ngu|trước khi ngủ|gio ngu|giờ ngủ|wind down|bedtime',
    build: () => ({
      kind: KIND.TRIGGER,
      title: 'Bắt đầu Wind Down / Sleep Focus',
      detail: 'Personal Automation “Sleep” (Wind Down begins), hoặc một nút trong Control Center để bạn chủ động chạy.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'manual-run',
    match: 'khi toi (chay|bam|nhan|ấn)|chạy shortcut|bam nut|bấm nút|bang tay|bằng tay|thu cong|thủ công|manual',
    build: () => ({
      kind: KIND.TRIGGER,
      title: 'Người dùng chạy Shortcut bằng tay',
      detail: 'Shortcut nằm trong ứng dụng Shortcuts, widget, Control Center hoặc Action Button — bạn là người kích hoạt.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'share-sheet',
    match: 'chia se|chia sẻ|share sheet|tu ung dung khac|từ ứng dụng khác',
    build: () => ({
      kind: KIND.TRIGGER,
      title: 'Nhận nội dung từ Share Sheet',
      detail: 'Bật “Show in Share Sheet” cho Shortcut và khai báo kiểu dữ liệu nhận vào (văn bản, URL, ảnh).',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'clipboard',
    match: 'sao chep|sao chép|clipboard|bo nho tam|bộ nhớ tạm|khi toi dan|khi tôi dán',
    build: () => ({
      kind: KIND.TRIGGER,
      title: 'Đọc clipboard khi người dùng chủ động chạy',
      detail: 'iOS chỉ cho đọc clipboard sau thao tác của người dùng và luôn hiển thị thông báo truy cập.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'url-received',
    match: 'nhan url|nhận url|nhan mot url|duong dan|đường dẫn|khi co link|khi có link',
    build: () => ({
      kind: KIND.TRIGGER,
      title: 'Nhận URL được chia sẻ vào Shortcut',
      detail: 'Khai báo Shortcut nhận URL từ Share Sheet; phần xử lý nội dung trang do Shortcut hoặc API thực hiện.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'location',
    match: 'den (cong ty|van phong|nha|truong)|đến (công ty|văn phòng|nhà|trường)|roi (nha|van phong)|vị trí|vi tri|khi toi ve|khi tôi về',
    build: () => ({
      kind: KIND.TRIGGER,
      title: 'Đến / rời một địa điểm',
      detail: 'Personal Automation “Arrive/Leave”; cần cấp quyền Vị trí “Luôn cho phép” cho ứng dụng Shortcuts.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'wifi',
    match: 'ket noi wifi|kết nối wifi|vao wifi|vào wifi|wifi (nha|nhà|cong ty)',
    build: () => ({
      kind: KIND.TRIGGER,
      title: 'Kết nối vào mạng Wi-Fi đã chọn',
      detail: 'Personal Automation “Wi-Fi”. Web App không đọc được trạng thái Wi-Fi; chỉ automation của iOS làm được.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'charging',
    match: 'cam sac|cắm sạc|khi sac|khi sạc|dang sac|đang sạc|charger',
    build: () => ({
      kind: KIND.TRIGGER,
      title: 'Thiết bị được cắm sạc',
      detail: 'Personal Automation “Charger” trong Shortcuts.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'alarm',
    match: 'bao thuc|báo thức|chuong bao|chuông báo|thuc day|thức dậy|alarm',
    build: () => ({
      kind: KIND.TRIGGER,
      title: 'Báo thức kêu / bạn tắt báo thức',
      detail: 'Personal Automation “Alarm” (khi dừng báo thức) hoặc “Sleep” khi thức giấc.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'focus-on',
    match: 'che do tap trung|chế độ tập trung|focus mode|bat focus|bật focus|khong lam phien|không làm phiền',
    build: () => ({
      kind: KIND.TRIGGER,
      title: 'Bật / tắt một chế độ Focus',
      detail: 'Personal Automation “Focus” với chế độ tương ứng (Work, Sleep, Personal…).',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'weekly',
    match: 'moi tuan|mỗi tuần|hang tuan|hằng tuần|thu (hai|ba|tu|nam|sau|bay)|chủ nhật|chu nhat',
    build: () => ({
      kind: KIND.TRIGGER,
      title: 'Lặp lại theo lịch tuần',
      detail: 'Chọn “Time of Day” và đặt Repeat = Weekly với các thứ mong muốn trong Personal Automation.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
];

/* ------------------------------------------------------------------ */
/* Điều kiện                                                           */
/* ------------------------------------------------------------------ */
export const CONDITIONS = [
  {
    id: 'cond-battery',
    match: '(duoi|dưới|thap hon|thấp hơn|<=?|nho hon|nhỏ hơn) ?\\d{1,3} ?%',
    build: ({ battery }) => ({
      kind: KIND.CONDITION,
      title: `Điều kiện: pin ≤ ${battery ?? 20}%`,
      detail: 'Đặt khối “If” trước hành động chính để tránh nhắc lại nhiều lần.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'cond-time',
    match: '(sau|truoc|trước) \\d{1,2} ?(gio|giờ|h)|trong khoang|trong khoảng',
    build: () => ({
      kind: KIND.CONDITION,
      title: 'Điều kiện: khung giờ',
      detail: 'Dùng “If” với Current Date / Format Date để chỉ chạy trong khoảng thời gian mong muốn.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'cond-language',
    match: 'tieng anh|tiếng anh|english|ngoai ngu|ngoại ngữ|ngon ngu|ngôn ngữ',
    build: () => ({
      kind: KIND.CONDITION,
      title: 'Điều kiện: ngôn ngữ của nội dung',
      detail: 'Shortcut không nhận diện ngôn ngữ tuyệt đối chính xác; có thể dùng “Detect Language” hoặc để AI trả về cả bản gốc khi không chắc.',
      platform: PLATFORM.API,
      requires: 'api-key',
    }),
  },
  {
    id: 'cond-url',
    match: 'neu (la|chua) (url|link)|nếu (là|chứa) (url|link)',
    build: () => ({
      kind: KIND.CONDITION,
      title: 'Điều kiện: nội dung là URL',
      detail: 'Dùng “If” kiểm tra nội dung bắt đầu bằng http/https trước khi mở bằng Safari.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
];

/* ------------------------------------------------------------------ */
/* Hành động                                                           */
/* ------------------------------------------------------------------ */
export const ACTIONS = [
  {
    id: 'open-websites',
    match: '(mo|mở) \\d* ?(website|trang web|trang|web|link|url)|mo nhanh|mở nhanh',
    build: ({ sites, count }) => ({
      kind: KIND.ACTION,
      title: sites.length
        ? `Mở ${sites.length} website thường dùng`
        : `Mở ${count ? `${count} ` : ''}website thường dùng`,
      detail: sites.length
        ? `Mở lần lượt: ${sites.join(', ')}. Mỗi URL là một hành động “Open URLs” trong Shortcut.`
        : 'Mỗi URL là một hành động “Open URLs”. Danh sách website do bạn nhập khi tạo Shortcut.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'notification',
    match: 'nhac nho|nhắc nhở|nhac toi|nhắc tôi|thong bao|thông báo|remind|canh bao|cảnh báo',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Hiển thị thông báo / lời nhắc',
      detail: 'Hành động “Show Notification” chỉ chạy khi Shortcut chạy; muốn nhắc đúng giờ thì dùng automation Time of Day kèm thông báo.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'summarize',
    match: 'tong hop|tổng hợp|tom tat|tóm tắt|tong ket|tổng kết|summary|summarize',
    build: () => ({
      kind: KIND.AI,
      title: 'AI tóm tắt nội dung',
      detail: 'Gửi dữ liệu tới nhà cung cấp AI đã cấu hình (OpenAI / Anthropic / Gemini) qua backend. Không nhúng API key vào Shortcut hay frontend.',
      platform: PLATFORM.API,
      requires: 'api-key',
    }),
  },
  {
    id: 'translate',
    match: 'dich|dịch|translate|ban dich|bản dịch',
    build: () => ({
      kind: KIND.AI,
      title: 'Dịch nội dung sang tiếng Việt',
      detail: 'Dùng hành động “Translate Text” có sẵn của iOS (chạy offline, miễn phí) hoặc gọi AI để bản dịch tự nhiên hơn.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'calendar-read',
    match: 'lich|calendar|su kien|sự kiện|cuoc hop|cuộc họp',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Lấy sự kiện lịch hôm nay',
      detail: 'Hành động “Find Calendar Events” với khoảng thời gian “Today”. Cần cấp quyền truy cập Lịch.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'calendar-write',
    match: 'tao (su kien|cuoc hop)|tạo (sự kiện|cuộc họp)|them vao lich|thêm vào lịch',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Tạo sự kiện trong Lịch',
      detail: 'Hành động “Add New Event” với tiêu đề, thời gian và lịch đích do bạn xác nhận.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'tasks',
    match: 'viec can lam|việc cần làm|danh sach viec|cong viec|công việc|to-do|todo|task|checklist|nhac viec|nhắc việc',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Đọc danh sách công việc hôm nay',
      detail: 'Lấy công việc từ ứng dụng Reminders, hoặc từ Smart Hub (dữ liệu lưu cục bộ trên thiết bị) tuỳ bạn chọn.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'note',
    match: 'ghi chu|ghi chú|tao ghi chu|lưu ghi chú|luu vao ghi chu|note',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Lưu vào Ghi chú',
      detail: 'Hành động “Append to Note” / “Create Note” của ứng dụng Notes.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'message',
    match: 'nhan tin|nhắn tin|gui tin|gửi tin|sms|imessage|zalo|messenger|whatsapp',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Gửi tin nhắn tới người nhận đã chọn',
      detail: 'Hành động “Send Message”. iOS luôn hiển thị bước xác nhận; Shortcut không gửi ngầm khi chưa được phép.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'email',
    match: 'email|gui mail|gửi mail|thu dien tu|thư điện tử',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Soạn email',
      detail: 'Hành động “Send Email” hoặc “Compose Email”. Bạn luôn xem được nội dung trước khi gửi.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'weather',
    match: 'thoi tiet|thời tiết|weather|nhiet do|nhiệt độ|du bao|dự báo|\\bmua\\b',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Lấy thời tiết hiện tại',
      detail: 'Hành động “Get Current Weather” (dữ liệu Apple Weather) hoặc gọi API thời tiết qua backend Smart Hub.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'music',
    match: 'nghe nhac|phat nhac|playlist|podcast|apple music|mo nhac',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Phát nhạc / playlist',
      detail: 'Hành động “Play Music” với playlist do bạn chọn. Cần quyền truy cập Apple Music.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'low-power',
    match: 'tiet kiem pin|tiết kiệm pin|low power|che do tiet kiem|chế độ tiết kiệm',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Bật chế độ tiết kiệm pin',
      detail: 'Hành động “Set Low Power Mode” (iOS 17+). Đây là thao tác hệ thống — web không làm thay được.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'sleep-mode',
    match: 'che do ngu|chế độ ngủ|sleep focus|bat focus|bật focus|tat focus|tắt focus',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Bật chế độ Focus / Sleep',
      detail: 'Hành động “Set Focus” với chế độ tương ứng, kèm thời lượng nếu cần.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'timer',
    match: 'hen gio|hẹn giờ|timer|dem nguoc|đếm ngược|bam gio|bấm giờ',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Khởi động bộ đếm giờ',
      detail: 'Hành động “Start Timer” với thời lượng cố định.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'screenshot',
    match: 'chup man hinh|chụp màn hình|screenshot',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Chụp màn hình',
      detail: 'Hành động “Take Screenshot”. Hệ thống luôn hiển thị chỉ báo khi chụp.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'ocr',
    match: 'chup anh|chụp ảnh|tu anh|từ ảnh|scan|ocr|van ban trong anh|văn bản trong ảnh',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Trích xuất văn bản từ ảnh (OCR)',
      detail: 'Hành động “Extract Text from Image” có sẵn trên iOS, hoặc gửi ảnh tới AI vision qua backend.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'clipboard-read',
    match: 'dan noi dung|dán nội dung|doc clipboard|đọc clipboard|lay clipboard',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Đọc nội dung clipboard',
      detail: 'Hành động “Get Clipboard”. iOS hiển thị thông báo truy cập và không cho đọc ngầm liên tục.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'clipboard-write',
    match: 'sao chep ket qua|sao chép kết quả|copy ket qua|dua vao clipboard|đưa vào clipboard',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Sao chép kết quả vào clipboard',
      detail: 'Hành động “Copy to Clipboard” để bạn dán sang ứng dụng khác.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'webhook',
    match: 'webhook|n8n|goi api|gọi api|may chu|máy chủ|backend|dong bo|đồng bộ',
    build: () => ({
      kind: KIND.AI,
      title: 'Gửi dữ liệu tới Webhook / n8n',
      detail: 'Hành động “Get Contents of URL” với POST + JSON tới webhook của bạn. Chưa cấu hình thì backend trả kết quả mô phỏng (mock).',
      platform: PLATFORM.API,
      requires: 'api-key',
    }),
  },
  {
    id: 'ai-write',
    match: 'phan tich|phân tích|de xuat|đề xuất|goi y|gợi ý|soan thao|soạn thảo|tao noi dung|tạo nội dung|tri tue nhan tao|trí tuệ nhân tạo|dung ai|dùng ai',
    build: () => ({
      kind: KIND.AI,
      title: 'Xử lý nội dung bằng AI',
      detail: 'Gọi backend Smart Hub → provider AI đã cấu hình. Prompt và dữ liệu chỉ được gửi khi bạn bấm chạy.',
      platform: PLATFORM.API,
      requires: 'api-key',
    }),
  },
  {
    id: 'open-url',
    match: 'mo safari|mở safari|mo trinh duyet|mở trình duyệt|mo url|mở url|di toi|đi tới',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Mở URL trong Safari',
      detail: 'Hành động “Open URLs”. Web App cũng mở được link bằng thẻ <a> khi bạn bấm.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'shortcut',
    }),
  },
  {
    id: 'home',
    match: 'bat den|bật đèn|tat den|tắt đèn|den phong|đèn phòng|homekit|o cam|ổ cắm|dieu hoa|điều hòa|thiet bi nha|thiết bị nhà|nha thong minh|nhà thông minh',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Điều khiển thiết bị HomeKit',
      detail: 'Hành động “Set Home Scene / Accessory”. Cần thiết bị tương thích HomeKit và quyền truy cập Nhà.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'health',
    match: 'suc khoe|sức khỏe|buoc chan|bước chân|giac ngu|giấc ngủ|health|nhip tim|nhịp tim',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Đọc dữ liệu Sức khỏe',
      detail: 'Hành động “Find Health Samples”. Cần quyền Sức khỏe; dữ liệu chỉ được xử lý khi bạn chạy Shortcut.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'file',
    match: 'luu (file|tep)|lưu (file|tệp)|xuat (file|tep)|xuất (file|tệp)|pdf|zip',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Lưu / xuất tệp',
      detail: 'Hành động “Save File” hoặc chia sẻ tệp qua Share Sheet.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
  {
    id: 'contacts',
    match: 'danh ba|danh bạ|lien he|liên hệ|contact',
    build: () => ({
      kind: KIND.ACTION,
      title: 'Tra cứu danh bạ',
      detail: 'Hành động “Find Contacts” — chỉ đọc thông tin liên hệ bạn đã lưu và đã cho phép.',
      platform: PLATFORM.SHORTCUTS,
      requires: 'permission',
    }),
  },
];

/* ------------------------------------------------------------------ */
/* Yêu cầu không thể thực hiện trên nền tảng Web / iOS công khai       */
/* ------------------------------------------------------------------ */
export const BLOCKERS = [
  {
    id: 'read-notifications',
    match: 'doc (toan bo )?thong bao|đọc (toàn bộ )?thông báo|lich su thong bao|notification center|doc tin nhan|đọc tin nhắn|doc sms|đọc sms',
    title: 'Đọc toàn bộ thông báo / tin nhắn',
    reason: 'iOS không cung cấp API cho Web App hay Shortcut đọc nội dung thông báo của ứng dụng khác. Không có cách hợp pháp nào làm việc này trên thiết bị không jailbreak.',
    alternative: 'Dùng Share Sheet để bạn chủ động chia sẻ nội dung cần xử lý, hoặc Focus Mode để lọc thông báo.',
    alternativePlatform: PLATFORM.SHORTCUTS,
  },
  {
    id: 'wifi-toggle',
    match: 'bat (wifi|wi-fi|bluetooth)|tắt (wifi|wi-fi|bluetooth)|bat du lieu di dong|bật dữ liệu di động',
    title: 'Bật / tắt Wi-Fi hoặc Bluetooth',
    reason: 'Web App không có quyền điều khiển radio của thiết bị. Shortcut cũng chỉ mở được trang Cài đặt Wi-Fi để bạn tự bấm.',
    alternative: 'Một Shortcut mở thẳng trang Wi-Fi trong Cài đặt (Open Settings URL) để bạn tắt trong hai giây.',
    alternativePlatform: PLATFORM.SHORTCUTS,
  },
  {
    id: 'background-loop',
    match: 'chay nen|chạy nền|theo doi lien tuc|theo dõi liên tục|24/7|luon luon theo doi|chay ngam|chạy ngầm',
    title: 'Chạy nền liên tục 24/7',
    reason: 'iOS giới hạn thời gian chạy nền của Web App; Safari có thể tạm dừng hoặc đóng tab. Không tồn tại vòng lặp nền vô hạn.',
    alternative: 'Dùng Personal Automation theo sự kiện (giờ, pin, vị trí) — hệ thống tự khởi động Shortcut đúng thời điểm.',
    alternativePlatform: PLATFORM.SHORTCUTS,
  },
  {
    id: 'auto-install',
    match: 'tu dong cai|tự động cài|cai dat shortcut (tu dong|ma khong)|cài thẳng|cai thang',
    title: 'Tự động cài Shortcut mà không cần xác nhận',
    reason: 'Apple yêu cầu người dùng xác nhận khi thêm Shortcut từ liên kết iCloud. Mọi website đều không thể vượt bước này.',
    alternative: 'Smart Hub xuất hướng dẫn từng bước và liên kết iCloud; bạn bấm “Add Shortcut” một lần trong ứng dụng Shortcuts.',
    alternativePlatform: PLATFORM.SHORTCUTS,
  },
  {
    id: 'clipboard-sniff',
    match: 'doc clipboard (lien tuc|ngam|tu dong)|theo doi clipboard|đọc clipboard ngầm',
    title: 'Đọc clipboard liên tục trong nền',
    reason: 'iOS chỉ cho đọc clipboard sau thao tác của người dùng và hiển thị thông báo truy cập. Đọc ngầm là hành vi bị chặn.',
    alternative: 'Module Clipboard AI: bạn dán nội dung (hoặc Share Sheet gửi vào Shortcut) rồi bấm xử lý.',
    alternativePlatform: PLATFORM.WEB,
  },
  {
    id: 'control-other-apps',
    match: 'dieu khien (ung dung|app) khac|điều khiển (ứng dụng|app) khác|tu dong bam|tu dong nhap|gia lap thao tac|giả lập thao tác',
    title: 'Tự động điều khiển ứng dụng khác',
    reason: 'iOS cách ly ứng dụng (sandbox). Không có API công khai để tự bấm nút hay nhập liệu trong ứng dụng khác.',
    alternative: 'Dùng URL Scheme / Share Sheet mà ứng dụng đó cung cấp, hoặc yêu cầu ứng dụng hỗ trợ Shortcuts Actions.',
    alternativePlatform: PLATFORM.SHORTCUTS,
  },
  {
    id: 'call-block',
    match: 'chan cuoc goi|chặn cuộc gọi|ghi am cuoc goi|ghi âm cuộc gọi|lich su cuoc goi|lịch sử cuộc gọi',
    title: 'Ghi âm / chặn cuộc gọi tự động',
    reason: 'Các API này không mở cho Web App và bị giới hạn bởi quyền riêng tư của iOS.',
    alternative: 'Dùng tính năng chặn số có sẵn trong Cài đặt → Điện thoại, hoặc ứng dụng chặn cuộc gọi được Apple cấp phép (Call Directory).',
    alternativePlatform: PLATFORM.UNSUPPORTED,
  },
];

/** Thư viện ý định dùng cho gợi ý và dữ liệu demo. */
export const INTENT_LIBRARY = [
  { id: 'morning-brief', label: 'Tổng hợp buổi sáng', triggers: ['time-daily', 'alarm'], actions: ['calendar-read', 'weather', 'tasks', 'summarize', 'notification'] },
  { id: 'battery-saver', label: 'Nhắc tiết kiệm pin', triggers: ['battery-low'], actions: ['notification', 'low-power'] },
  { id: 'wind-down', label: 'Tổng kết trước khi ngủ', triggers: ['sleep'], actions: ['tasks', 'summarize', 'sleep-mode', 'note'] },
  { id: 'quick-launch', label: 'Mở nhanh bộ website', triggers: ['manual-run'], actions: ['open-websites', 'open-url'] },
  { id: 'translate-flow', label: 'Dịch nội dung chia sẻ', triggers: ['share-sheet', 'clipboard'], actions: ['translate', 'clipboard-write'] },
  { id: 'capture-flow', label: 'Lưu nội dung để xử lý sau', triggers: ['share-sheet'], actions: ['note', 'summarize', 'webhook'] },
];

/* ------------------------------------------------------------------ */
/* Biên dịch regex (bản có dấu + bản không dấu)                        */
/* ------------------------------------------------------------------ */
for (const bucket of [TRIGGERS, CONDITIONS, ACTIONS, BLOCKERS]) {
  for (const rule of bucket) {
    const source = rule.match;
    rule.re = new RegExp(source, 'i');
    rule.reAscii = rule.ascii === false ? rule.re : new RegExp(stripDiacritics(source), 'i');
  }
}
