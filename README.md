# BitXanh 12 — Website ôn tập & thi Tin học 12 (Học kỳ I)

Ứng dụng web ôn tập gamification và thi trắc nghiệm trực tuyến dành cho học sinh lớp 12 và giáo viên, xây dựng bằng **React + TypeScript + Tailwind CSS + Express + Firebase Authentication + Cloud Firestore + Recharts + QRCode**.

## 1. Cấu trúc mã nguồn

- `src/pages/`: `LandingAuthPage.tsx` (Đăng nhập/Đăng ký/Quên mật khẩu/Google), `StudentWorkspace.tsx` (Lộ trình 6 chặng, XP/Streak, Phòng thi QR, Thống kê & Bảng xếp hạng), `TeacherDashboard.tsx` (Quản lý phòng thi QR, Ngân hàng câu hỏi + Nhập Excel/CSV, Đề thi + Nhân bản, Theo dõi trực tiếp & Xuất Excel/CSV).
- `src/components/`: `PracticeSession.tsx`, `OnlineExamRunner.tsx`, `QrScannerModal.tsx`, `QrRoomModal.tsx`, `MascotAvatar.tsx`, `ErrorBoundary.tsx`, `Toast.tsx`.
- `src/data/questions.ts`: 30 câu hỏi trắc nghiệm chuẩn Tin học 12 Học kỳ I chia thành 6 chặng (AI, Thiết bị mạng, Giao thức Internet, Ứng xử số, HTML cơ bản, Biểu mẫu & CSS).
- `src/services/`: `api.ts` (gọi backend kèm Firebase ID Token), `firestoreService.ts` (đồng bộ hồ sơ, bảng xếp hạng không PII, tiến độ học tập, thành tích).
- `src/utils/`: `examLogic.ts`, `spreadsheet.ts`, `validation.ts`.
- `server/examEngine.ts` & `server.ts`: Máy chủ Express xác thực Firebase ID token qua Google JWKS, kiểm soát thời gian thi, chống nộp trùng, xáo trộn câu hỏi/đáp án, chấm điểm server-side và bảo mật đáp án.
- `firebase-blueprint.json`, `firestore.rules`, `security_spec.md`: Lược đồ và quy tắc bảo mật Cloud Firestore.

## 2. Cấu hình Firebase & Đăng nhập Google / Email

1. Dự án đã được cấp cấu hình tự động trong `firebase-applet-config.json`.
2. **Bật Đăng nhập Email/Mật khẩu (bắt buộc nếu dùng đăng ký/đăng nhập email):**
   - Mở **Firebase Console** → chọn dự án của bạn → **Authentication** → **Sign-in method**.
   - Chọn **Email/Password** → gạt **Enable** → **Save**.
   - Đăng nhập bằng **Google** đã được cấu hình sẵn khi khởi tạo Firebase.
3. **Authorized domains:** Trong **Authentication → Settings → Authorized domains**, đảm bảo có tên miền triển khai của bạn (ví dụ `localhost` và domain Cloud Run).
4. **Quyền giáo viên:** Tài khoản email đã xác minh trùng với `BOOTSTRAP_TEACHER_EMAIL` (`lethanhngoc5129@gmail.com`) tự động có quyền giáo viên. Mọi tài khoản đăng ký mới mặc định là `student` và không thể tự nâng quyền lên `teacher` (bảo vệ ở cả `firestore.rules` và backend `server.ts`).
5. **Khuyến nghị bảo mật:** Trước khi chia sẻ rộng rãi ứng dụng cho toàn trường, hãy rà soát và kiểm tra lại `firestore.rules` cùng danh sách giáo viên trong collection `teachers`.

## 3. Khởi chạy, kiểm thử và triển khai

```bash
# Chạy môi trường phát triển (Express + Vite cùng cổng 3000)
npm run dev

# Kiểm tra TypeScript
npm run lint

# Chạy bộ kiểm thử đơn vị và tích hợp (Vitest)
npm test

# Build bản sản xuất (Frontend + Backend)
npm run build

# Khởi chạy bản sản xuất
npm start
```

## 4. Biến môi trường (`.env.example`)

- `GEMINI_API_KEY`: Biến mặc định của môi trường AI Studio (ứng dụng hiện không gọi API LLM trong luồng học tập).
- `APP_URL`: URL gốc của ứng dụng.
- `FIREBASE_PROJECT_ID` (tùy chọn): Tự động đọc từ `firebase-applet-config.json` nếu không truyền biến môi trường.
