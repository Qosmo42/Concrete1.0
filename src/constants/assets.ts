import { BadgeDefinition, StageDefinition } from '../types';

export const ASSETS = {
  mascotHappy: '/src/assets/images/mascot_bitxanh_happy_1797770943323.jpg',
  mascotCelebrate: '/src/assets/images/mascot_bitxanh_celebrate_1797770942745.jpg',
  mascotThinking: '/src/assets/images/mascot_bitxanh_thinking_1797770942813.jpg',
  heroPortal: '/src/assets/images/hero_student_portal_1797770940517.jpg',
} as const;

export const BOOTSTRAP_TEACHER_EMAIL = 'lethanhngoc5129@gmail.com';

export const DIFFICULTY_LABELS: Record<string, string> = {
  nhan_biet: 'Nhận biết',
  thong_hieu: 'Thông hiểu',
  van_dung: 'Vận dụng',
};

export const RESULT_MODE_LABELS: Record<string, string> = {
  hidden: 'Ẩn điểm sau khi nộp',
  score_only: 'Chỉ hiển thị điểm số',
  score_and_review: 'Hiển thị điểm và lời giải',
};

export const STAGES: StageDefinition[] = [
  {
    id: 1,
    title: 'Chặng 1: Trí tuệ nhân tạo (AI)',
    shortTitle: 'Trí tuệ nhân tạo',
    topic: 'Trí tuệ nhân tạo AI',
    description: 'Khái niệm AI, học máy, ứng dụng thực tiễn và AI tạo sinh.',
    iconName: 'brain',
    xpReward: 50,
  },
  {
    id: 2,
    title: 'Chặng 2: Mạng máy tính & Thiết bị',
    shortTitle: 'Thiết bị mạng',
    topic: 'Mạng máy tính và Internet',
    description: 'Chức năng Switch, Router, Modem, điểm truy cập không dây.',
    iconName: 'network',
    xpReward: 50,
  },
  {
    id: 3,
    title: 'Chặng 3: Giao thức Internet & IP',
    shortTitle: 'Giao thức Internet',
    topic: 'Giao thức mạng và Internet',
    description: 'TCP/IP, HTTP/HTTPS, DNS, địa chỉ IP và chia sẻ tài nguyên.',
    iconName: 'globe',
    xpReward: 60,
  },
  {
    id: 4,
    title: 'Chặng 4: Giao tiếp & Ứng xử số',
    shortTitle: 'Ứng xử số',
    topic: 'Giao tiếp và ứng xử trong môi trường số',
    description: 'Văn hóa mạng, bảo vệ tài khoản, phòng chống lừa đảo và bản quyền.',
    iconName: 'shield',
    xpReward: 60,
  },
  {
    id: 5,
    title: 'Chặng 5: Cấu trúc & Thẻ HTML cơ bản',
    shortTitle: 'HTML cơ bản',
    topic: 'HTML và cấu trúc trang web',
    description: 'Bộ khung HTML5, tiêu đề, liên kết, hình ảnh, danh sách và bảng.',
    iconName: 'code',
    xpReward: 70,
  },
  {
    id: 6,
    title: 'Chặng 6: Biểu mẫu HTML & CSS',
    shortTitle: 'Biểu mẫu & CSS',
    topic: 'CSS và định dạng trang web',
    description: 'Thẻ form, bộ chọn CSS, mô hình hộp Box Model và độ ưu tiên.',
    iconName: 'palette',
    xpReward: 80,
  },
];

export const BADGES: BadgeDefinition[] = [
  {
    id: 'first_step',
    title: 'Khởi đầu xanh',
    description: 'Hoàn thành chặng ôn tập đầu tiên.',
    category: 'progress',
    iconName: 'sparkles',
  },
  {
    id: 'streak_3',
    title: 'Bền bỉ 3 ngày',
    description: 'Duy trì chuỗi học tập 3 ngày liên tiếp.',
    category: 'streak',
    iconName: 'flame',
  },
  {
    id: 'sharp_mind',
    title: 'Chính xác tuyệt đối',
    description: 'Đạt điểm 5/5 ở ít nhất một chặng ôn tập.',
    category: 'mastery',
    iconName: 'target',
  },
  {
    id: 'web_builder',
    title: 'Kiến trúc sư Web',
    description: 'Hoàn thành cả Chặng 5 (HTML) và Chặng 6 (CSS).',
    category: 'progress',
    iconName: 'code',
  },
  {
    id: 'semester_master',
    title: 'Chinh phục Học kỳ I',
    description: 'Hoàn thành toàn bộ 6 chặng ôn tập (30 câu hỏi).',
    category: 'mastery',
    iconName: 'award',
  },
  {
    id: 'exam_challenger',
    title: 'Thí sinh tự tin',
    description: 'Hoàn thành và nộp bài ít nhất 1 phòng thi trực tuyến.',
    category: 'exam',
    iconName: 'checkCircle',
  },
];

export const TOPIC_LIST: string[] = Array.from(new Set(STAGES.map((s) => s.topic)));
