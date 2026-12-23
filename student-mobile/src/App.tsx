import { useState } from 'react';
import { Home, BookOpen, ClipboardCheck, Award, User, GraduationCap } from 'lucide-react';
import { StudentUser } from './lib/api';
import { AuthScreen } from './pages/AuthScreen';
import { HomeScreen } from './pages/HomeScreen';
import { CoursesScreen } from './pages/CoursesScreen';
import { AssessmentsScreen } from './pages/AssessmentsScreen';
import { ResultsScreen } from './pages/ResultsScreen';
import { ProfileScreen } from './pages/ProfileScreen';

type Tab = 'home' | 'courses' | 'assessments' | 'results' | 'profile';

export default function App() {
  const [user, setUser] = useState<StudentUser | null>(() => {
    const raw = localStorage.getItem('lms_student_user');
    return raw ? JSON.parse(raw) : null;
  });
  const [tab, setTab] = useState<Tab>('home');

  function handleLogin(token: string, u: StudentUser) {
    localStorage.setItem('lms_student_token', token);
    localStorage.setItem('lms_student_user', JSON.stringify(u));
    setUser(u);
  }

  function handleLogout() {
    localStorage.removeItem('lms_student_token');
    localStorage.removeItem('lms_student_user');
    setUser(null);
  }

  return (
    <div className="min-h-screen bg-slate-200 flex justify-center">
      {/* Mobile-first Viewport Container */}
      <div className="w-full max-w-md bg-slate-50 min-h-screen flex flex-col shadow-2xl relative">
        {!user ? (
          <AuthScreen onLogin={handleLogin} />
        ) : (
          <>
            <header className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between sticky top-0 z-20">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-600 flex items-center justify-center">
                  <GraduationCap className="w-4 h-4 text-white" />
                </div>
                <span className="font-bold text-sm text-slate-900">Acadexa Student</span>
              </div>
              <span className="text-xs font-medium text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-full">
                {user.rollNumber || 'Student'}
              </span>
            </header>

            <main className="flex-1 pb-20 overflow-y-auto">
              {tab === 'home' && <HomeScreen user={user} onNavigate={(t) => setTab(t)} />}
              {tab === 'courses' && <CoursesScreen />}
              {tab === 'assessments' && <AssessmentsScreen onSubmitted={() => setTab('results')} />}
              {tab === 'results' && <ResultsScreen />}
              {tab === 'profile' && (
                <ProfileScreen
                  user={user}
                  onUpdate={(u) => {
                    localStorage.setItem('lms_student_user', JSON.stringify(u));
                    setUser(u);
                  }}
                  onLogout={handleLogout}
                />
              )}
            </main>

            {/* Bottom Navigation */}
            <nav className="fixed bottom-0 w-full max-w-md bg-white border-t border-slate-200 h-16 flex items-center justify-around px-2 z-30">
              {[
                { key: 'home', label: 'Home', icon: Home },
                { key: 'courses', label: 'My Courses', icon: BookOpen },
                { key: 'assessments', label: 'Assessments', icon: ClipboardCheck },
                { key: 'results', label: 'Results', icon: Award },
                { key: 'profile', label: 'Profile', icon: User },
              ].map((item) => {
                const Icon = item.icon;
                const active = tab === item.key;
                return (
                  <button
                    key={item.key}
                    onClick={() => setTab(item.key as Tab)}
                    className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1 rounded-xl transition ${active ? 'text-indigo-600' : 'text-slate-400 hover:text-slate-600'
                      }`}
                  >
                    <Icon className={`w-5 h-5 ${active ? 'stroke-[2.5]' : ''}`} />
                    <span className="text-[10px] font-semibold">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </>
        )}
      </div>
    </div>
  );
}
