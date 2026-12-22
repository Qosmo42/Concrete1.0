import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import Navbar from '../components/Navbar';
import KanbanBoard from '../components/KanbanBoard';
import TaskModal from '../components/TaskModal';
import Analytics from '../components/Analytics';
import { api, errorMessage } from '../api/client';
import { getSocket } from '../lib/socket';
import { canEdit } from '../types';
import type { Priority, Project, Role, Task, TaskStatus, WorkspaceDetail } from '../types';

// replace if it exists, add if it doesn't (makes socket events idempotent)
const upsert = (list: Task[], task: Task) =>
  list.some((t) => t._id === task._id) ? list.map((t) => (t._id === task._id ? task : t)) : [...list, task];

export default function ProjectBoard() {
  const { projectId } = useParams();

  const [project, setProject] = useState<Project | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceDetail | null>(null);
  const [myRole, setMyRole] = useState<Role>('viewer');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<'board' | 'analytics'>('board');
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');

  const loadTasks = useCallback(async () => {
    const { data } = await api.get<{ tasks: Task[] }>(`/projects/${projectId}/tasks?limit=200`);
    setTasks(data.tasks);
  }, [projectId]);

  // initial load
  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get<{ project: Project; myRole: Role }>(`/projects/${projectId}`);
        setProject(data.project);
        setMyRole(data.myRole);
        const ws = await api.get<{ workspace: WorkspaceDetail }>(`/workspaces/${data.project.workspace}`);
        setWorkspace(ws.data.workspace);
        await loadTasks();
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setLoading(false);
      }
    })();
  }, [projectId, loadTasks]);

  // live updates: join the project room and listen
  useEffect(() => {
    if (!projectId) return;
    const socket = getSocket();

    const join = () => {
      socket.emit('project:join', projectId);
      setConnected(true);
      loadTasks().catch(() => {}); // catch up on anything missed while offline
    };
    const onDisconnect = () => setConnected(false);
    const onTask = ({ task }: { task: Task }) => setTasks((prev) => upsert(prev, task));
    const onDeleted = ({ taskId }: { taskId: string }) => setTasks((prev) => prev.filter((t) => t._id !== taskId));

    socket.on('connect', join);
    socket.on('disconnect', onDisconnect);
    socket.on('task:created', onTask);
    socket.on('task:updated', onTask);
    socket.on('task:moved', onTask);
    socket.on('task:deleted', onDeleted);
    if (socket.connected) join();

    return () => {
      socket.emit('project:leave', projectId);
      socket.off('connect', join);
      socket.off('disconnect', onDisconnect);
      socket.off('task:created', onTask);
      socket.off('task:updated', onTask);
      socket.off('task:moved', onTask);
      socket.off('task:deleted', onDeleted);
    };
  }, [projectId, loadTasks]);

  async function moveTask(id: string, status: TaskStatus, order: number) {
    // optimistic: update the screen first, then tell the server
    setTasks((prev) => prev.map((t) => (t._id === id ? { ...t, status, order } : t)));
    try {
      await api.patch(`/tasks/${id}/move`, { status, order });
    } catch (err) {
      setError(errorMessage(err));
      loadTasks(); // roll back to the server's truth
    }
  }

  async function createTask(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const { data } = await api.post<{ task: Task }>(`/projects/${projectId}/tasks`, { title, priority });
      setTasks((prev) => upsert(prev, data.task));
      setTitle('');
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const editable = canEdit(myRole);
  const selected = tasks.find((t) => t._id === selectedId) ?? null;
  const people = workspace?.members.map((m) => m.user) ?? [];

  if (loading) {
    return (
      <>
        <Navbar />
        <p className="p-8 text-slate-500">Loading board...</p>
      </>
    );
  }

  if (!project) {
    return (
      <>
        <Navbar />
        <div className="mx-auto max-w-3xl p-8">
          <div className="rounded bg-red-50 p-3 text-red-600">{error || 'Project not found'}</div>
          <Link to="/" className="mt-4 inline-block text-indigo-600 hover:underline">
            Back to dashboard
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Link to={`/w/${project.workspace}`} className="text-sm text-indigo-600 hover:underline">
          &larr; {workspace?.name ?? 'Workspace'}
        </Link>

        <div className="mb-6 mt-2 flex items-start justify-between">
          <div>
            <h2 className="text-2xl font-semibold">{project.name}</h2>
            <p className="text-sm text-slate-500">{project.description || 'No description'}</p>
          </div>
          <span className="flex items-center gap-2 text-sm text-slate-500">
            <span className={`h-2.5 w-2.5 rounded-full ${connected ? 'bg-green-500' : 'bg-slate-300'}`} />
            {connected ? 'Live' : 'Offline'}
          </span>
        </div>

        {error && <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-600">{error}</div>}

        <div className="mb-6 flex gap-1 border-b border-slate-200">
          {(['board', 'analytics'] as const).map((t) => (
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

        {tab === 'board' && (
          <>
            {editable ? (
              <form onSubmit={createTask} className="mb-6 flex flex-wrap gap-2">
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="New task title"
                  className="min-w-64 flex-1 rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                />
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as Priority)}
                  className="rounded-md border border-slate-300 px-3 py-2"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
                <button className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700">
                  Add task
                </button>
              </form>
            ) : (
              <p className="mb-4 text-sm text-slate-500">You have view-only access to this project.</p>
            )}

            <KanbanBoard tasks={tasks} canDrag={editable} onMove={moveTask} onOpen={(t) => setSelectedId(t._id)} />
          </>
        )}

        {tab === 'analytics' && projectId && <Analytics projectId={projectId} />}
      </main>

      {selected && (
        <TaskModal
          key={selected._id}
          task={selected}
          people={people}
          canEdit={editable}
          onClose={() => setSelectedId(null)}
          onSaved={(t) => setTasks((prev) => upsert(prev, t))}
          onDeleted={(id) => setTasks((prev) => prev.filter((t) => t._id !== id))}
        />
      )}
    </>
  );
}