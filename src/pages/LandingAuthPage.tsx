import React, { useState } from 'react';
import { ArrowRight, BookOpen, BarChart3, CheckCircle2, Eye, EyeOff, KeyRound, Mail, QrCode, ShieldCheck, User } from 'lucide-react';
import { ASSETS } from '../constants/assets';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../components/common/Toast';
import { MascotAvatar } from '../components/common/MascotAvatar';
import { loginSchema, registerSchema, resetPasswordSchema } from '../utils/validation';

type AuthMode = 'login' | 'register' | 'reset';

export function LandingAuthPage({ pendingRoomCode }: { pendingRoomCode?: string | null }) {
  const { loginWithEmail, registerWithEmail, loginWithGoogle, sendResetEmail, loadingAction } = useAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [className, setClassName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState(false);
  const [heroFailed, setHeroFailed] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setResetSuccess(false);

    if (mode === 'login') {
      const parsed = loginSchema.safeParse({ email, password });
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message || 'Vui lòng kiểm tra thông tin đăng nhập.');
        return;
      }
      try {
        await loginWithEmail(parsed.data.email, parsed.data.password);
        showToast('Đăng nhập thành công. Chào mừng bạn quay lại!', 'success');
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
      }
      return;
    }

    if (mode === 'register') {
      const parsed = registerSchema.safeParse({ displayName, className, email, password, confirmPassword });
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message || 'Thông tin đăng ký chưa hợp lệ.');
        return;
      }
      try {
        await registerWithEmail({
          displayName: parsed.data.displayName,
          className: parsed.data.className,
          email: parsed.data.email,
          password: parsed.data.password,
        });
        showToast('Tạo tài khoản học sinh thành công!', 'success');
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Không thể đăng ký tài khoản.');
      }
      return;
    }

    const parsed = resetPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Email không hợp lệ.');
      return;
    }
    try {
      await sendResetEmail(parsed.data.email);
      setResetSuccess(true);
      showToast('Đã gửi liên kết đặt lại mật khẩu tới email của bạn.', 'success');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể gửi email đặt lại mật khẩu.');
    }
  };

  const handleGoogle = async () => {
    setFormError(null);
    try {
      await loginWithGoogle();
      showToast('Đăng nhập Google thành công!', 'success');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Đăng nhập Google thất bại.');
    }
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-border-hairline">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-extrabold tracking-tight text-navy-900 whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <span className="w-7 h-7 rounded-lg bg-brand-500 text-white inline-flex items-center justify-center text-sm font-mono">
              B
            </span>
            BitXanh 12
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-navy-600">
            <button
              type="button"
              onClick={() => scrollToSection('lo-trinh')}
              className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Lộ trình
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('phong-thi')}
              className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Phòng thi QR
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('giao-vien')}
              className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Giáo viên
            </button>
          </nav>

          <button
            type="button"
            onClick={() => {
              setMode('register');
              scrollToSection('auth-panel');
            }}
            className="btn-tactile-primary px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Bắt đầu ngay
          </button>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Main Hero Split */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-6 lg:py-8">
          {pendingRoomCode && (
            <div className="mb-5 bg-brand-50 border border-brand-100 rounded-xl px-4 py-3 text-sm text-navy-900 flex items-center gap-2.5">
              <QrCode className="w-4 h-4 text-brand-600 shrink-0" />
              <span>
                Bạn vừa quét mã phòng thi <strong className="font-mono">{pendingRoomCode}</strong>. Vui lòng đăng nhập để bắt đầu làm bài.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
            {/* Left Content Column */}
            <div className="lg:col-span-7 flex flex-col justify-between gap-5">
              <div>
                <p className="text-sm font-medium text-brand-600 mb-2">
                  Tin học 12 · Học kỳ I · Ôn tập &amp; Thi trực tuyến
                </p>
                <h1 className="text-3xl sm:text-4xl lg:text-[46px] font-extrabold tracking-tight text-navy-900 leading-[1.14] max-w-2xl">
                  Ôn chắc kiến thức, tự tin vào phòng thi Tin học 12
                </h1>
                <p className="mt-3 text-sm sm:text-base text-navy-600 max-w-xl leading-relaxed text-pretty">
                  Lộ trình 6 chặng 30 câu hỏi trắc nghiệm AI, Mạng máy tính, Ứng xử số, HTML &amp; CSS, kết hợp phòng thi QR đếm giờ và phân tích lỗi sai trực tiếp.
                </p>
              </div>

              <div className="rounded-2xl overflow-hidden border border-border-hairline bg-white relative flex-1 min-h-[210px] max-h-[290px]">
                {!heroFailed ? (
                  <img
                    src={ASSETS.heroPortal}
                    alt="Không gian học tập Tin học 12 hiện đại cùng BitXanh 12"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-surface-subtle flex items-center justify-center p-8 text-center">
                    <MascotAvatar mood="happy" size="lg" />
                  </div>
                )}
              </div>
            </div>

            {/* Right Auth Card */}
            <div
              id="auth-panel"
              className="lg:col-span-5 bg-white border border-border-hairline rounded-2xl p-6 sm:p-7 flex flex-col justify-center"
            >
              <div className="flex items-center gap-3 mb-5">
                <MascotAvatar mood="happy" size="sm" />
                <div>
                  <h2 className="text-xl font-bold text-navy-900">
                    {mode === 'login'
                      ? 'Đăng nhập tài khoản'
                      : mode === 'register'
                        ? 'Tạo tài khoản học sinh'
                        : 'Khôi phục mật khẩu'}
                  </h2>
                  <p className="text-xs text-navy-600">
                    {mode === 'register'
                      ? 'Tự động lưu tiến độ XP, chuỗi ngày học và lịch sử thi'
                      : 'Học sinh và giáo viên dùng chung cổng đăng nhập an toàn'}
                  </p>
                </div>
              </div>

              {/* Segmented Tabs */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-surface-subtle rounded-lg mb-5" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => {
                    setMode('login');
                    setFormError(null);
                    setResetSuccess(false);
                  }}
                  className={`py-2 px-3 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-white text-navy-900 shadow-xs'
                      : 'text-navy-600 hover:text-navy-900'
                  }`}
                >
                  Đăng nhập
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
                  onClick={() => {
                    setMode('register');
                    setFormError(null);
                    setResetSuccess(false);
                  }}
                  className={`py-2 px-3 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                    mode === 'register'
                      ? 'bg-white text-navy-900 shadow-xs'
                      : 'text-navy-600 hover:text-navy-900'
                  }`}
                >
                  Đăng ký
                </button>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="mb-4 rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-800 leading-snug"
                >
                  {formError}
                </div>
              )}

              {resetSuccess && (
                <div
                  role="status"
                  className="mb-4 rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-sm text-emerald-800 flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>Đã gửi email hướng dẫn đặt lại mật khẩu. Vui lòng kiểm tra hộp thư của bạn.</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
                {mode === 'register' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label htmlFor="auth-name" className="block text-xs font-semibold text-navy-900 mb-1">
                        Họ và tên
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-navy-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          id="auth-name"
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Nguyễn Minh An"
                          autoComplete="name"
                          className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-border-hairline bg-white text-navy-900 focus:border-brand-500 focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="auth-class" className="block text-xs font-semibold text-navy-900 mb-1">
                        Lớp (tùy chọn)
                      </label>
                      <input
                        id="auth-class"
                        type="text"
                        value={className}
                        onChange={(e) => setClassName(e.target.value)}
                        placeholder="12A1"
                        className="w-full px-3 py-2.5 text-sm rounded-lg border border-border-hairline bg-white text-navy-900 focus:border-brand-500 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-xs font-semibold text-navy-900 mb-1">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-navy-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="hocsinh@truong.edu.vn"
                      autoComplete="email"
                      className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-border-hairline bg-white text-navy-900 focus:border-brand-500 focus:outline-none"
                    />
                  </div>
                </div>

                {mode !== 'reset' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="auth-password" className="block text-xs font-semibold text-navy-900">
                        Mật khẩu
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('reset');
                            setFormError(null);
                          }}
                          className="text-xs font-medium text-brand-600 hover:underline cursor-pointer"
                        >
                          Quên mật khẩu?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-navy-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Ít nhất 6 ký tự"
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        className="w-full pl-9 pr-10 py-2.5 text-sm rounded-lg border border-border-hairline bg-white text-navy-900 focus:border-brand-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-navy-400 hover:text-navy-900 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {mode === 'register' && (
                  <div>
                    <label htmlFor="auth-confirm" className="block text-xs font-semibold text-navy-900 mb-1">
                      Xác nhận mật khẩu
                    </label>
                    <input
                      id="auth-confirm"
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Nhập lại mật khẩu"
                      autoComplete="new-password"
                      className="w-full px-3 py-2.5 text-sm rounded-lg border border-border-hairline bg-white text-navy-900 focus:border-brand-500 focus:outline-none"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loadingAction}
                  className="btn-tactile-primary w-full py-2.5 px-4 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                >
                  {loadingAction
                    ? 'Đang xử lý...'
                    : mode === 'login'
                      ? 'Đăng nhập'
                      : mode === 'register'
                        ? 'Tạo tài khoản'
                        : 'Gửi liên kết khôi phục'}
                  {!loadingAction && <ArrowRight className="w-4 h-4" />}
                </button>
              </form>

              {mode === 'reset' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setFormError(null);
                  }}
                  className="mt-4 text-sm font-medium text-navy-600 hover:text-navy-900 text-center cursor-pointer"
                >
                  Quay lại đăng nhập
                </button>
              ) : (
                <>
                  <div className="my-4 flex items-center gap-3 text-xs text-navy-400">
                    <div className="flex-1 h-px bg-border-hairline" />
                    <span>hoặc</span>
                    <div className="flex-1 h-px bg-border-hairline" />
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogle}
                    disabled={loadingAction}
                    className="btn-tactile-outline w-full py-2.5 px-4 rounded-lg text-sm font-semibold flex items-center justify-center gap-2.5 disabled:opacity-60 cursor-pointer"
                  >
                    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    Tiếp tục với Google
                  </button>
                </>
              )}

              <p className="mt-4 text-xs text-navy-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-brand-600" />
                Tài khoản đăng ký mới mặc định có quyền học sinh để đảm bảo công bằng phòng thi.
              </p>
            </div>
          </div>
        </section>

        {/* Feature Overview Strip (Single-level clean dividers) */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-10">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-border-hairline pt-7">
            <div id="lo-trinh" className="space-y-2">
              <div className="w-10 h-10 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center">
                <BookOpen className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-navy-900">01. Lộ trình 6 chặng trực quan</h3>
              <p className="text-sm text-navy-600 leading-relaxed">
                30 câu hỏi trắc nghiệm chuẩn Học kỳ I chia thành 6 chặng ngắn. Phản hồi đúng/sai ngay lập tức kèm giải thích rõ ràng và chế độ ôn lại câu sai.
              </p>
            </div>

            <div id="phong-thi" className="space-y-2">
              <div className="w-10 h-10 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center">
                <QrCode className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-navy-900">02. Phòng thi QR &amp; đếm giờ</h3>
              <p className="text-sm text-navy-600 leading-relaxed">
                Quét QR bằng camera điện thoại hoặc nhập mã phòng. Tự động lưu đáp án, phục hồi khi tải lại trang và chống nộp bài trùng lặp phía máy chủ.
              </p>
            </div>

            <div id="giao-vien" className="space-y-2">
              <div className="w-10 h-10 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center">
                <BarChart3 className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-navy-900">03. Không gian quản lý giáo viên</h3>
              <p className="text-sm text-navy-600 leading-relaxed">
                Quản lý ngân hàng câu hỏi, nhập đề từ Excel/CSV, sinh mã QR phòng thi, theo dõi học sinh theo thời gian thực và xuất bảng điểm nhanh chóng.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border-hairline bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-navy-600">
          <span>BitXanh 12 · Nền tảng ôn tập &amp; thi Tin học 12 Học kỳ I</span>
          <span>Bảo vệ bởi Firebase Authentication &amp; Cloud Firestore</span>
        </div>
      </footer>
    </div>
  );
}
