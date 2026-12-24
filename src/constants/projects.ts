import {
  BookOpen,
  ChartColumnIncreasing,
  ChefHat,
  CloudUpload,
  FileImage,
  LayoutGrid,
  Printer,
  ShieldCheck,
  Timer,
  Wallet,
  WifiOff,
} from 'lucide-react'
import { APP_DOWNLOAD_URL } from '@/constants/landing'
import type { Project } from '@/types/project'

const shot = (name: string) => `/images/projects/bien-dong-pos/${name}.webp`

export const PROJECTS: Project[] = [
  {
    slug: 'bien-dong-pos',
    name: 'Biển Đồng POS',
    tagline: 'Phần mềm bán hàng cho nhà hàng hải sản',
    field: 'Nhà hàng, F&B',
    platform: 'Máy tính bảng Android',
    scopes: ['Thiết kế UI/UX', 'Phát triển ứng dụng', 'Tích hợp máy in', 'Đồng bộ đám mây'],
    overview:
      'Biển Đồng POS là ứng dụng bán hàng chúng tôi làm riêng cho nhà hàng hải sản Biển Đồng. Nhân viên dùng một máy tính bảng để quản lý bàn, gọi món, gửi phiếu xuống bếp và thanh toán. Chủ quán theo dõi doanh thu, thu chi, nhân viên và in thực đơn cũng trên chiếc máy đó.',
    problems: [
      { icon: Timer, text: 'Quán đông khách vào giờ cao điểm nên gọi món và thanh toán phải nhanh, ít thao tác.' },
      { icon: WifiOff, text: 'Mạng Internet có lúc chập chờn nhưng việc bán hàng không được dừng.' },
      { icon: ChefHat, text: 'Bếp chỉ cần nhận món mới gọi, và không cần phiếu cho đồ uống hay bia.' },
      { icon: ShieldCheck, text: 'Chủ quán cần số liệu doanh thu rõ ràng và không muốn mất dữ liệu khi máy hỏng.' },
      { icon: FileImage, text: 'Mỗi lần đổi món hay đổi giá, quán lại phải thuê thiết kế và in lại thực đơn.' },
    ],
    solutions: [
      {
        title: 'Bán hàng tại bàn',
        icon: LayoutGrid,
        items: [
          'Sơ đồ bàn theo khu vực và quầy mang về. Màu sắc cho biết ngay bàn nào trống, bàn nào đang có khách.',
          'Chuyển bàn, gộp bàn, tách hóa đơn chỉ trong vài lần chạm.',
          'Đặt bàn trước nhiều ngày và gọi món sẵn. Khách đến thì chuyển đơn sang bàn.',
          'Gọi món kèm ghi chú, nhập số lượng trực tiếp. Danh sách chỉ hiện những món đang còn.',
        ],
      },
      {
        title: 'Bếp và máy in',
        icon: Printer,
        items: [
          'In phiếu bếp chỉ gồm các món vừa thêm. Có thể loại các danh mục không cần in, như bia hay đồ uống.',
          'In hóa đơn qua máy in nhiệt LAN/USB hoặc qua hộp thoại in của Android.',
        ],
      },
      {
        title: 'Thanh toán linh hoạt',
        icon: Wallet,
        items: [
          'Nhận tiền mặt và chuyển khoản.',
          'Tạo chương trình giảm giá theo phần trăm hoặc theo số tiền, có điều kiện đơn tối thiểu.',
          'Thêm phụ thu khi cần.',
        ],
      },
      {
        title: 'Thực đơn in ấn',
        icon: BookOpen,
        items: [
          'Xuất thực đơn thành ảnh PNG hoặc file PDF khổ A4, đúng nhận diện thương hiệu: tông đỏ đô và vàng đồng, họa tiết sóng biển, logo, thông tin liên hệ và Wi-Fi.',
          'Chọn món cần in, chia theo danh mục, bật hoặc tắt ảnh món.',
          'Chia sẻ thực đơn ngay qua Zalo hoặc Messenger.',
        ],
      },
      {
        title: 'Quản lý',
        icon: ChartColumnIncreasing,
        items: [
          'Trang chủ cho biết doanh thu trong ngày, món bán chạy và tình trạng bàn.',
          'Báo cáo doanh thu theo ngày, tuần, tháng, năm, xuất được ra Excel.',
          'Ghi thu chi, lưu lịch sử hóa đơn, in lại hoặc hủy hóa đơn.',
          'Quản lý nhân viên và bảng chấm công theo tháng.',
          'Đăng nhập bằng mã PIN 6 số. Các thao tác quan trọng cũng phải nhập PIN.',
        ],
      },
      {
        title: 'An toàn dữ liệu',
        icon: CloudUpload,
        items: [
          'App chạy hoàn toàn offline, mất mạng vẫn bán bình thường.',
          'Khi có mạng, dữ liệu tự đồng bộ lên đám mây (Supabase). Nếu máy hỏng, cài app lên máy mới là khôi phục được toàn bộ.',
          'App tự sao lưu lên Google Drive mỗi ngày và giữ 14 bản gần nhất.',
        ],
      },
    ],
    screenshots: [
      {
        src: shot('tong-quan'),
        title: 'Trang chủ',
        caption: 'Doanh thu, đơn hàng, bàn đang phục vụ và món bán chạy trong ngày.',
      },
      {
        src: shot('quan-ly-ban'),
        title: 'Quản lý bàn',
        caption: 'Sơ đồ bàn theo màu: bàn có khách, bàn trống, tiền tạm tính và thời gian ngồi.',
      },
      {
        src: shot('thuc-don'),
        title: 'Thực đơn',
        caption: 'Quản lý món theo danh mục, bật/tắt còn món, đánh dấu món bán chạy.',
      },
      {
        src: shot('bao-cao'),
        title: 'Báo cáo doanh thu',
        caption: 'Xem doanh thu theo ngày, tuần, tháng, năm; tách tiền mặt và chuyển khoản, xuất Excel.',
      },
      {
        src: shot('cham-cong'),
        title: 'Bảng chấm công',
        caption: 'Chấm công nhân viên theo tháng: đủ công, nửa công, nghỉ hoặc tính theo giờ.',
      },
      {
        src: shot('xuat-menu'),
        title: 'Xuất menu để in',
        caption: 'Chọn mẫu, chọn món rồi xuất PNG/PDF 300 DPI để in hoặc chia sẻ.',
      },
    ],
    downloadUrl: APP_DOWNLOAD_URL,
  },
]

export const findProject = (slug: string | undefined) => PROJECTS.find((p) => p.slug === slug)
