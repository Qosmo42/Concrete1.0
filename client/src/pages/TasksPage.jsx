import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckSquare, Edit3, Plus, Search, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import ConfirmModal from '../components/ConfirmModal';
import { PriorityBadge } from '../components/Badges';
import {
  extractApiError,
  formatDate,
  isOverdue,
  TASK_PRIORITIES,
  TASK_STATUSES,
  toDateInputValue,
} from '../utils/helpers';

const TasksPage = () => {
  const [tasks, setTasks] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [sort, setSort] = useState('dueDate');

  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    api
      .get('/projects', { params: { limit: 100 } })
      .then((res) => setProjects(res.data.projects || []))
      .catch(() => {});
  }, []);

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    try {
      const params = { sort };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;
      if (priorityFilter) params.priority = priorityFilter;
      if (projectFilter) params.projectId = projectFilter;
      const { data } = await api.get('/tasks', { params });
      setTasks(data.tasks || []);
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to load tasks.'));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, priorityFilter, projectFilter, sort]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchTasks();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchTasks]);

  const handleStatusChange = async (taskId, nextStatus) => {
    try {
      const { data } = await api.put(`/tasks/${taskId}`, { status: nextStatus });
      setTasks((prev) => prev.map((t) => (t._id === taskId ? data.task : t)));
      toast.success('Task status updated.');
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to update status.'));
    }
  };

  const openEditModal = (task) => {
    setEditTarget(task);
    setEditForm({
      title: task.title,
      description: task.description || '',
      status: task.status,
      priority: task.priority,
      dueDate: toDateInputValue(task.dueDate),
      projectId: task.projectId?._id || task.projectId || '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editForm.title.trim()) {
      toast.error('Task title is required.');
      return;
    }
    setSavingEdit(true);
    try {
      const { data } = await api.put(`/tasks/${editTarget._id}`, {
        ...editForm,
        title: editForm.title.trim(),
        description: editForm.description.trim(),
      });
      setTasks((prev) => prev.map((t) => (t._id === editTarget._id ? data.task : t)));
      toast.success('Task updated successfully.');
      setEditTarget(null);
      setEditForm(null);
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to update task.'));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/tasks/${deleteTarget._id}`);
      setTasks((prev) => prev.filter((t) => t._id !== deleteTarget._id));
      toast.success('Task deleted successfully.');
      setDeleteTarget(null);
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to delete task.'));
    } finally {
      setDeleting(false);
    }
  };

  const hasActiveFilters = search || statusFilter || priorityFilter || projectFilter;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Tasks</h2>
          <p className="mt-1 text-sm text-slate-500">
            Search, filter, prioritize, and update tasks across all your projects.
          </p>
        </div>
        <Link to="/tasks/new" className="btn-primary">
          <Plus className="h-4 w-4" />
          <span>Create Task</span>
        </Link>
      </div>

      {/* Filters toolbar */}
      <div className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks..."
            className="input-field pl-10"
            aria-label="Search tasks by title"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field"
          aria-label="Filter by status"
        >
          <option value="">All Statuses</option>
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="input-field"
          aria-label="Filter by priority"
        >
          <option value="">All Priorities</option>
          {TASK_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <select
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="input-field"
          aria-label="Filter by project"
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="input-field"
          aria-label="Sort tasks by due date"
        >
          <option value="dueDate">Due Date (Soonest)</option>
          <option value="-dueDate">Due Date (Latest)</option>
          <option value="-createdAt">Newest Created</option>
        </select>
      </div>

      {hasActiveFilters && (
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Showing {tasks.length} filtered task(s)</span>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setStatusFilter('');
              setPriorityFilter('');
              setProjectFilter('');
            }}
            className="font-semibold text-brand-600 hover:underline"
          >
            Clear all filters
          </button>
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading tasks..." />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title={hasActiveFilters ? 'No tasks match your filters' : 'No tasks yet'}
          description={
            hasActiveFilters
              ? 'Try clearing or adjusting your search criteria.'
              : 'Create your first task and assign it to a project.'
          }
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('');
                  setPriorityFilter('');
                  setProjectFilter('');
                }}
                className="btn-secondary"
              >
                Clear filters
              </button>
            ) : (
              <Link to="/tasks/new" className="btn-primary">
                <Plus className="h-4 w-4" /> Create Task
              </Link>
            )
          }
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3.5 font-medium">Task</th>
                  <th className="px-5 py-3.5 font-medium">Project</th>
                  <th className="px-5 py-3.5 font-medium">Priority</th>
                  <th className="px-5 py-3.5 font-medium">Due Date</th>
                  <th className="px-5 py-3.5 font-medium">Status</th>
                  <th className="px-5 py-3.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tasks.map((task) => {
                  const overdue = isOverdue(task.dueDate, task.status);
                  return (
                    <tr key={task._id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-900">{task.title}</p>
                        {task.description && (
                          <p className="mt-0.5 line-clamp-1 max-w-xs text-xs text-slate-500">
                            {task.description}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        {task.projectId?._id ? (
                          <Link
                            to={`/projects/${task.projectId._id}`}
                            className="font-medium text-brand-600 hover:underline"
                          >
                            {task.projectId.name}
                          </Link>
                        ) : (
                          <span className="text-slate-400">Deleted Project</span>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <PriorityBadge priority={task.priority} />
                      </td>
                      <td
                        className={`px-5 py-4 whitespace-nowrap ${
                          overdue ? 'font-medium text-rose-600' : 'text-slate-600'
                        }`}
                      >
                        {formatDate(task.dueDate)}
                        {overdue && (
                          <span className="ml-1.5 rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">
                            Overdue
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <select
                          value={task.status}
                          onChange={(e) => handleStatusChange(task._id, e.target.value)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-brand-500 focus:outline-none"
                          aria-label={`Update status for ${task.title}`}
                        >
                          {TASK_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(task)}
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                            aria-label={`Edit ${task.title}`}
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(task)}
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                            aria-label={`Delete ${task.title}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Task Modal */}
      {editTarget && editForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Edit Task</h3>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                aria-label="Close edit modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="mt-5 space-y-4">
              <div>
                <label className="label-text" htmlFor="modal-title">
                  Title
                </label>
                <input
                  id="modal-title"
                  type="text"
                  value={editForm.title}
                  onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="label-text" htmlFor="modal-desc">
                  Description
                </label>
                <textarea
                  id="modal-desc"
                  rows={3}
                  value={editForm.description}
                  onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label-text" htmlFor="modal-project">
                    Project
                  </label>
                  <select
                    id="modal-project"
                    value={editForm.projectId}
                    onChange={(e) => setEditForm((p) => ({ ...p, projectId: e.target.value }))}
                    className="input-field"
                  >
                    {projects.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label-text" htmlFor="modal-due">
                    Due Date
                  </label>
                  <input
                    id="modal-due"
                    type="date"
                    value={editForm.dueDate}
                    onChange={(e) => setEditForm((p) => ({ ...p, dueDate: e.target.value }))}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label-text" htmlFor="modal-status">
                    Status
                  </label>
                  <select
                    id="modal-status"
                    value={editForm.status}
                    onChange={(e) => setEditForm((p) => ({ ...p, status: e.target.value }))}
                    className="input-field"
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label-text" htmlFor="modal-priority">
                    Priority
                  </label>
                  <select
                    id="modal-priority"
                    value={editForm.priority}
                    onChange={(e) => setEditForm((p) => ({ ...p, priority: e.target.value }))}
                    className="input-field"
                  >
                    {TASK_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={savingEdit} className="btn-primary">
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Task"
        description={`Are you sure you want to delete "${deleteTarget?.title}"?`}
        confirmText="Delete Task"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

export default TasksPage;
