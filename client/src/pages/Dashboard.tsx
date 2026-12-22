import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import { api, errorMessage } from '../api/client';
import { useAppSelector } from '../store/hooks';
import type { WorkspaceSummary } from '../types';

export default function Dashboard() {
  const user = useAppSelector((s) => s.auth.user);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      const { data } = await api.get<{ workspaces: WorkspaceSummary[] }>('/workspaces');
      setWorkspaces(data.workspaces);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await api.post('/workspaces', { name });
      setName('');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <h2 className="text-2xl font-semibold">Welcome, {user?.name}</h2>
        <p className="mb-6 text-slate-500">Choose a workspace or create a new one.</p>

        {error && <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-600">{error}</div>}

        <form onSubmit={create} className="mb-8 flex max-w-md gap-2">
          <input
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="New workspace name"
            className="flex-1 rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
          />
          <button className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700">
            Create
          </button>
        </form>

        {loading ? (
          <p className="text-slate-500">Loading...</p>
        ) : workspaces.length === 0 ? (
          <p className="text-slate-500">You have no workspaces yet. Create your first one above.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {workspaces.map((w) => (
              <Link
                key={w.id}
                to={`/w/${w.id}`}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-400 hover:shadow"
              >
                <h3 className="text-lg font-semibold">{w.name}</h3>
                <p className="mt-1 text-sm text-slate-500">
                  {w.memberCount} member{w.memberCount === 1 ? '' : 's'}
                </p>
                <span className="mt-3 inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium capitalize text-indigo-700">
                  {w.myRole}
                </span>
              </Link>
            ))}
          </div>
        )}
      </main>
    </>
  );
}