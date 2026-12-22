import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Navbar from '../components/Navbar';
import { api, errorMessage } from '../api/client';
import { useAppSelector } from '../store/hooks';
import { isAdmin } from '../types';
import type { ActivityItem, Project, Role, WorkspaceDetail } from '../types';

type Tab = 'projects' | 'members' | 'activity';

export default function Workspace() {
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const me = useAppSelector((s) => s.auth.user);

  const [ws, setWs] = useState<WorkspaceDetail | null>(null);
  const [myRole, setMyRole] = useState<Role>('viewer');
  const [projects, setProjects] = useState<Project[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [tab, setTab] = useState<Tab>('projects');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  // forms
  const [projName, setProjName] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [email, setEmail] = useState('');
  const [newRole, setNewRole] = useState<'admin' | 'member' | 'viewer'>('member');

  const loadWorkspace = useCallback(async () => {
    const { data } = await api.get<{ workspace: WorkspaceDetail; myRole: Role }>(`/workspaces/${workspaceId}`);
    setWs(data.workspace);
    setMyRole(data.myRole);
  }, [workspaceId]);

  const loadProjects = useCallback(async () => {
    const { data } = await api.get<{ projects: Project[] }>(`/workspaces/${workspaceId}/projects`);
    setProjects(data.projects);
  }, [workspaceId]);

  const loadActivity = useCallback(async () => {
    const { data } = await api.get<{ activity: ActivityItem[] }>(`/workspaces/${workspaceId}/activity`);
    setActivity(data.activity);
  }, [workspaceId]);

  useEffect(() => {
    Promise.all([loadWorkspace(), loadProjects()])
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [loadWorkspace, loadProjects]);

  useEffect(() => {
    if (tab === 'activity') loadActivity().catch((err) => setError(errorMessage(err)));
  }, [tab, loadActivity]);

  // run an action, show any error, then refresh
  async function run(action: () => Promise<unknown>, after: () => Promise<unknown>) {
    setError('');
    try {
      await action();
      await after();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function createProject(e: FormEvent) {
    e.preventDefault();
    run(
      () => api.post(`/workspaces/${workspaceId}/projects`, { name: projName, description: projDesc || undefined }),
      async () => {
        setProjName('');
        setProjDesc('');
        await loadProjects();
      }
    );
  }

  function deleteProject(id: string) {
    if (!window.confirm('Delete this project and all its tasks?')) return;
    run(() => api.delete(`/projects/${id}`), loadProjects);
  }

  function addMember(e: FormEvent) {
    e.preventDefault();
    run(
      () => api.post(`/workspaces/${workspaceId}/members`, { email, role: newRole }),
      async () => {
        setEmail('');
        await loadWorkspace();
      }
    );
  }

  function changeRole(userId: string, role: string) {
    run(() => api.patch(`/workspaces/${workspaceId}/members/${userId}`, { role }), loadWorkspace);
  }

  function removeMember(userId: string) {
    if (!window.confirm('Remove this member?')) return;
    run(() => api.delete(`/workspaces/${workspaceId}/members/${userId}`), loadWorkspace);
  }

  async function deleteWorkspace() {
    if (!window.confirm('Delete this workspace? Projects will be orphaned.')) return;
    try {
      await api.delete(`/workspaces/${workspaceId}`);
      navigate('/');
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  if (loading) {
    return (
      <>
        <Navbar />
        <p className="p-8 text-slate-500">Loading...</p>
      </>
    );
  }

  if (!ws) {
    return (
      <>
        <Navbar />
        <div className="mx-auto max-w-3xl p-8">
          <div className="rounded bg-red-50 p-3 text-red-600">{error || 'Workspace not found'}</div>
          <Link to="/" className="mt-4 inline-block text-indigo-600 hover:underline">
            Back to dashboard
          </Link>
        </div>
      </>
    );
  }

  const admin = isAdmin(myRole);

  return (
    <>
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Link to="/" className="text-sm text-indigo-600 hover:underline">
          &larr; All workspaces
        </Link>
        <div className="mb-6 mt-2 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-semibold">{ws.name}</h2>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium capitalize text-indigo-700">
              {myRole}
            </span>
          </div>
          {myRole === 'owner' && (
            <button
              onClick={deleteWorkspace}
              className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50"
            >
              Delete workspace
            </button>
          )}
        </div>

        {error && <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-600">{error}</div>}

        <div className="mb-6 flex gap-1 border-b border-slate-200">
          {(['projects', 'members', 'activity'] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2 text-sm font-medium capitalize ${
                tab === t ? 'border-b-2 border-indigo-600 text-indigo-600' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === 'projects' && (
          <section>
            {admin && (
              <form onSubmit={createProject} className="mb-6 flex flex-wrap gap-2">
                <input
                  required
                  minLength={2}
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  placeholder="Project name"
                  className="rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                />
                <input
                  value={projDesc}
                  onChange={(e) => setProjDesc(e.target.value)}
                  placeholder="Description (optional)"
                  className="min-w-64 flex-1 rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                />
                <button className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700">
                  Add project
                </button>
              </form>
            )}

            {projects.length === 0 ? (
              <p className="text-slate-500">
                No projects yet. {admin ? 'Create one above.' : 'Ask an admin to create one.'}
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {projects.map((p) => (
                  <div key={p._id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                    <Link to={`/p/${p._id}`} className="text-lg font-semibold hover:text-indigo-600">
                      {p.name}
                    </Link>
                    <p className="mt-1 line-clamp-2 text-sm text-slate-500">{p.description || 'No description'}</p>
                    <div className="mt-4 flex items-center justify-between text-sm">
                      <Link to={`/p/${p._id}`} className="text-indigo-600 hover:underline">
                        Open board
                      </Link>
                      {admin && (
                        <button onClick={() => deleteProject(p._id)} className="text-red-500 hover:underline">
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'members' && (
          <section>
            {admin && (
              <form onSubmit={addMember} className="mb-6 flex flex-wrap gap-2">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Member email (must have an account)"
                  className="min-w-72 rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                />
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as 'admin' | 'member' | 'viewer')}
                  className="rounded-md border border-slate-300 px-3 py-2"
                >
                  <option value="admin">Admin</option>
                  <option value="member">Member</option>
                  <option value="viewer">Viewer</option>
                </select>
                <button className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700">
                  Add member
                </button>
              </form>
            )}

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              {ws.members.map((m) => (
                <div
                  key={m.user._id}
                  className="flex items-center justify-between border-b border-slate-100 px-4 py-3 last:border-0"
                >
                  <div>
                    <p className="font-medium">
                      {m.user.name} {m.user._id === me?.id && <span className="text-slate-400">(you)</span>}
                    </p>
                    <p className="text-sm text-slate-500">{m.user.email}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {admin && m.role !== 'owner' ? (
                      <>
                        <select
                          value={m.role}
                          onChange={(e) => changeRole(m.user._id, e.target.value)}
                          className="rounded-md border border-slate-300 px-2 py-1 text-sm"
                        >
                          <option value="admin">Admin</option>
                          <option value="member">Member</option>
                          <option value="viewer">Viewer</option>
                        </select>
                        <button onClick={() => removeMember(m.user._id)} className="text-sm text-red-500 hover:underline">
                          Remove
                        </button>
                      </>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium capitalize">
                        {m.role}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === 'activity' && (
          <section className="rounded-xl border border-slate-200 bg-white">
            {activity.length === 0 ? (
              <p className="p-4 text-slate-500">No activity yet.</p>
            ) : (
              activity.map((a) => (
                <div key={a._id} className="flex items-start justify-between border-b border-slate-100 px-4 py-3 last:border-0">
                  <p className="text-sm">{a.message}</p>
                  <time className="ml-4 whitespace-nowrap text-xs text-slate-400">
                    {new Date(a.createdAt).toLocaleString()}
                  </time>
                </div>
              ))
            )}
          </section>
        )}
      </main>
    </>
  );
}