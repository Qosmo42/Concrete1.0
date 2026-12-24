import {
  Beer,
  Boxes,
  ChartColumnIncreasing,
  CircleCheck,
  CodeXml,
  Coffee,
  FileText,
  MessageSquareMore,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Users,
  UtensilsCrossed,
  Wrench,
} from 'lucide-react'
import type { BusinessModel, Feature, PosProduct, ProcessStep } from '@/types/landing'

const img = (name: string) => `/images/landing/${name}.webp`

export const SECTION_IDS = {
  MODELS: 'mo-hinh',
  FEATURES: 'tinh-nang',
  PROCESS: 'quy-trinh',
  CONTACT: 'lien-he',
} as const

/** Tạm ẩn nút "Tải app" ở trang chủ. Đổi thành true để hiện lại. */
export const SHOW_APP_DOWNLOAD = false

// ?download=... makes Supabase send Content-Disposition: attachment so the browser downloads the file
export const APP_DOWNLOAD_URL =
  'https://evphidkmqtytfnzpurqy.supabase.co/storage/v1/object/public/releases/biendong.apk?download=biendong.apk'

export const BUSINESS_MODELS: BusinessModel[] = [
  {
    title: 'Nhà hàng',
    description: 'Quản lý bàn, gọi món, bếp, thanh toán và doanh thu.',
    image: img('nha-hang'),
    icon: UtensilsCrossed,
  },
  {
    title: 'Quán nhậu',
    description: 'Quản lý bàn, order nhanh, chuyển bàn, tách hóa đơn.',
    image: img('quan-nhau'),
    icon: Beer,
  },
  {
    title: 'Quán cà phê',
    description: 'Quản lý menu, topping, đơn hàng và doanh thu.',
    image: img('quan-ca-phe'),
    icon: Coffee,
  },
  {
    title: 'Cửa hàng điện nước',
    description: 'Quản lý sản phẩm, tồn kho, nhập xuất và công nợ.',
    image: img('dien-nuoc'),
    icon: Wrench,
  },
  {
    title: 'Cửa hàng bán lẻ',
    description: 'Bán hàng nhanh, quét mã vạch, quản lý kho và khuyến mãi.',
    image: img('ban-le'),
    icon: ShoppingCart,
  },
  {
    title: 'Theo yêu cầu',
    description: 'Phát triển tính năng riêng theo nghiệp vụ của bạn.',
    image: img('theo-yeu-cau'),
    icon: CodeXml,
  },
]

export const FEATURES: Feature[] = [
  { title: 'Quản lý bán hàng', description: 'Tạo đơn, thanh toán, in hóa đơn.', icon: ShoppingCart },
  { title: 'Quản lý kho', description: 'Theo dõi nhập, xuất, tồn kho.', icon: Boxes },
  { title: 'Quản lý khách hàng', description: 'Lưu trữ thông tin, lịch sử mua hàng.', icon: Users },
  { title: 'Báo cáo thống kê', description: 'Doanh thu, chi phí, món bán chạy.', icon: ChartColumnIncreasing },
  { title: 'Quản lý mọi lúc', description: 'Trên máy tính, điện thoại, máy tính bảng.', icon: Smartphone },
  { title: 'Phân quyền nhân viên', description: 'Quản lý tài khoản và quyền truy cập.', icon: ShieldCheck },
]

export const PROCESS_STEPS: ProcessStep[] = [
  { title: 'Tiếp nhận yêu cầu', icon: MessageSquareMore },
  { title: 'Phân tích & thiết kế', icon: FileText },
  { title: 'Phát triển phần mềm', icon: CodeXml },
  { title: 'Kiểm thử & bàn giao', icon: CircleCheck },
  { title: 'Bảo trì & nâng cấp', icon: Settings },
]

export const POS_PRODUCTS: PosProduct[] = [
  { name: 'Tôm nướng', price: '129.000đ', image: img('tom-nuong') },
  { name: 'Mực hấp', price: '149.000đ', image: img('muc-hap') },
  { name: 'Cá chiên', price: '119.000đ', image: img('ca-chien') },
  { name: 'Gỏi hải sản', price: '99.000đ', image: img('goi-hai-san') },
  { name: 'Ốc hương', price: '139.000đ', image: img('oc-huong') },
  { name: 'Bia Sài Gòn', price: '25.000đ', image: img('bia-sai-gon') },
]

// Món ăn trên màn hình điện thoại QR Order: dùng tạm ảnh quán nhậu (có món nướng)
export const QR_FOOD_IMAGE = img('quan-nhau')

/** Ảnh màn hình thật của Biển Đồng POS, hiển thị trên máy POS để bàn trong mockup. */
export const POS_SCREEN_IMAGE = '/images/projects/bien-dong-pos/tong-quan.webp'
