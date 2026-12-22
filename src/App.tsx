import React, { useEffect, useState } from 'react';
import { GraduationCap, LogOut, WifiOff, BookOpen } from 'lucide-react';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { useNetworkStatus } from './hooks/useNetworkStatus';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ToastProvider, useToast } from './components/common/Toast';
import { LandingAuthPage } from './pages/LandingAuthPage';
import { StudentWorkspace } from './pages/StudentWorkspace';
import { TeacherDashboard } from './pages/TeacherDashboard';
import { extractRoomCodeFromInput } from './utils/examLogic';

function AppShell() {
  const { profile, authReady, logout } = useAuth();
  const isOnline = useNetworkStatus();
  const { showToast } = useToast();

  const [pendingRoomCode, setPendingRoomCode] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('room');
    return raw ? extractRoomCodeFromInput(raw) : null;
  });

  // Teachers can switch between Teacher Management and Student Preview; students cannot!
  const [teacherViewMode, setTeacherViewMode] = useState<'teacher' | 'student'>('teacher');

  useEffect(() => {
    if (pendingRoomCode) {
      const cleanUrl = window.location.pathname;
      window.history.replaceState({}, '', cleanUrl);
    }
  }, [pendingRoomCode]);

  const handleLogout = async () => {
    await logout();
    showToast('Đã đăng xuất khỏi tài khoản.', 'info');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 rounded-xl bg-brand-500 text-white font-mono font-bold text-lg flex items-center justify-center mx-auto animate-pulse">
            B
          </div>
          <p className="text-sm text-navy-600 font-medium">Đang tải không gian học tập...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      {!isOnline && (
        <div
          role="alert"
          className="bg-amber-600 text-white px-4 py-2 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2"
        >
          <WifiOff className="w-4 h-4 shrink-0" />
          Bạn đang mất kết nối mạng. Tiến độ sẽ tiếp tục lưu khi có Internet trở lại.
        </div>
      )}

      {!profile ? (
        <LandingAuthPage pendingRoomCode={pendingRoomCode} />
      ) : (
        <>
          <header className="sticky top-0 z-30 bg-white border-b border-border-hairline">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
              <div className="text-lg font-extrabold tracking-tight text-navy-900 whitespace-nowrap shrink-0 flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-brand-500 text-white inline-flex items-center justify-center text-sm font-mono">
                  B
                </span>
                BitXanh 12
              </div>

              {profile.role === 'teacher' && (
                <div className="inline-flex items-center gap-1 p-1 bg-surface-subtle rounded-lg border border-border-hairline">
                  <button
                    type="button"
                    onClick={() => setTeacherViewMode('teacher')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      teacherViewMode === 'teacher'
                        ? 'bg-white text-navy-900 shadow-xs'
                        : 'text-navy-600 hover:text-navy-900'
                    }`}
                  >
                    <GraduationCap className="w-3.5 h-3.5" />
                    Giáo viên
                  </button>
                  <button
                    type="button"
                    onClick={() => setTeacherViewMode('student')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      teacherViewMode === 'student'
                        ? 'bg-white text-navy-900 shadow-xs'
                        : 'text-navy-600 hover:text-navy-900'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    Học sinh
                  </button>
                </div>
              )}

              <div className="flex items-center gap-3 shrink-0">
                <div className="hidden sm:block text-right leading-tight">
                  <div className="text-sm font-bold text-navy-900 truncate max-w-[160px]">
                    {profile.displayName}
                  </div>
                  <div className="text-xs text-navy-600">
                    {profile.role === 'teacher' ? 'Giáo viên' : 'Học sinh'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Đăng xuất"
                  className="btn-tactile-outline px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden sm:inline">Đăng xuất</span>
                </button>
              </div>
            </div>
          </header>

          <main className="flex-1">
            {profile.role === 'teacher' && teacherViewMode === 'teacher' ? (
              <TeacherDashboard />
            ) : (
              <StudentWorkspace
                initialRoomCode={pendingRoomCode}
                onClearInitialRoom={() => setPendingRoomCode(null)}
              />
            )}
          </main>
        </>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AppShell />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
