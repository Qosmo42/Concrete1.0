import { Link, useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { logout } from '../store/authSlice';
import { disconnectSocket } from '../lib/socket';
import NotificationBell from './NotificationBell';

export default function Navbar() {
  const user = useAppSelector((s) => s.auth.user);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  async function handleLogout() {
    disconnectSocket();
    await dispatch(logout());
    navigate('/login');
  }

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
        <Link to="/" className="text-lg font-bold text-indigo-600">
          WorkSync
        </Link>
        <div className="flex items-center gap-4 text-sm">
          <NotificationBell />
          <span className="text-slate-600">{user?.name}</span>
          <button onClick={handleLogout} className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-100">
            Log out
          </button>
        </div>
      </div>
    </header>
  );
}