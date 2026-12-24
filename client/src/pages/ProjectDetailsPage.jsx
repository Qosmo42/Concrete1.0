import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  CheckSquare,
  Edit3,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import ConfirmModal from '../components/ConfirmModal';
import { PriorityBadge, StatusBadge } from '../components/Badges';
import {
  extractApiError,
  formatDate,
  isOverdue,
  PROJECT_PRIORITIES,
  PROJECT_STATUSES,
  TASK_STATUSES,
  toDateInputValue,
} from '../utils/helpers';

const ProjectDetailsPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const [project, setProject] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editForm, setEditForm] = useState(null);

  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false);
  const [deletingProject, setDeletingProject] = useState(false);
  const [deleteTaskTarget, setDeleteTaskTarget] = useState(null);
  const [deletingTask, setDeletingTask] = useState(false);

  const fetchProject = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/projects/${id}`);
      setProject(data.project);
      setTasks(data.tasks || []);
      setEditForm({
        name: data.project.name,
        description: data.project.description || '',
        startDate: toDateInputValue(data.project.startDate),
        deadline: toDateInputValue(data.project.deadline),
        status: data.project.status,
        priority: data.project.priority,
      });
    } catch (error) {
      toast.error(extractApiError(error, 'Could not load project details.'));
      navigate('/projects', { replace: true });
    } finally {
      setLoading(false);
    }
  }, [id, navigate]);

  useEffect(() => {
    fetchProject();
  }, [fetchProject]);

  const handleSaveProject = async (e) => {
    e.preventDefault();
    if (!editForm.name.trim()) {
      toast.error('Project name is required.');
      return;
    }
    if (new Date(editForm.deadline) < new Date(editForm.startDate)) {
      toast.error('Deadline cannot be earlier than the start date.');
      return;
    }

    setSaving(true);
    try {
      const { data } = await api.put(`/projects/${id}`, {
        ...editForm,
        name: editForm.name.trim(),
        description: editForm.description.trim(),
      });
      setProject((prev) => ({ ...prev, ...data.project }));
      setEditing(false);
      toast.success('Project updated successfully.');
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to update project.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProject = async () => {
    setDeletingProject(true);
    try {
      await api.delete(`/projects/${id}`);
      toast.success('Project deleted successfully.');
      navigate('/projects', { replace: true });
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to delete project.'));
      setDeletingProject(false);
    }
  };

  const handleTaskStatusChange = async (taskId, nextStatus) => {
    try {
      const { data } = await api.put(`/tasks/${taskId}`, { status: nextStatus });
      setTasks((prev) => prev.map((t) => (t._id === taskId ? { ...t, ...data.task } : t)));
      toast.success('Task status updated.');
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to update task status.'));
    }
  };

  const handleDeleteTask = async () => {
    if (!deleteTaskTarget) return;
    setDeletingTask(true);
    try {
      await api.delete(`/tasks/${deleteTaskTarget._id}`);
      setTasks((prev) => prev.filter((t) => t._id !== deleteTaskTarget._id));
      toast.success('Task deleted successfully.');
      setDeleteTaskTarget(null);
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to delete task.'));
    } finally {
      setDeletingTask(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading project details..." />;
  if (!project) return null;

  const completedCount = tasks.filter((t) => t.status === 'Completed').length;
  const progress = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/projects"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Projects
        </Link>
        <div className="flex items-center gap-2">
          {!editing && (
            <button type="button" onClick={() => setEditing(true)} className="btn-secondary">
              <Edit3 className="h-4 w-4" />
              Edit Project
            </button>
          )}
          <button
            type="button"
            onClick={() => setDeleteProjectOpen(true)}
            className="btn-danger"
          >
            <Trash2 className="h-4 w-4" />
            Delete
          </button>
        </div>
      </div>

      {/* Project overview / edit form */}
      <div className="card p-6 sm:p-7">
        {editing ? (
          <form onSubmit={handleSaveProject} className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Edit Project</h2>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Cancel editing"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="label-text" htmlFor="edit-name">
                Project Name
              </label>
              <input
                id="edit-name"
                type="text"
                value={editForm.name}
                onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text" htmlFor="edit-desc">
                Description
              </label>
              <textarea
                id="edit-desc"
                rows={3}
                value={editForm.description}
                onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                className="input-field"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="label-text" htmlFor="edit-start">
                  Start Date
                </label>
                <input
                  id="edit-start"
                  type="date"
                  value={editForm.startDate}
                  onChange={(e) => setEditForm((p) => ({ ...p, startDate: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="label-text" htmlFor="edit-deadline">
                  Deadline
                </label>
                <input
                  id="edit-deadline"
                  type="date"
                  value={editForm.deadline}
                  onChange={(e) => setEditForm((p) => ({ ...p, deadline: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="label-text" htmlFor="edit-status">
                  Status
                </label>
                <select
                  id="edit-status"
                  value={editForm.status}
                  onChange={(e) => setEditForm((p) => ({ ...p, status: e.target.value }))}
                  className="input-field"
                >
                  {PROJECT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label-text" htmlFor="edit-priority">
                  Priority
                </label>
                <select
                  id="edit-priority"
                  value={editForm.priority}
                  onChange={(e) => setEditForm((p) => ({ ...p, priority: e.target.value }))}
                  className="input-field"
                >
                  {PROJECT_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setEditing(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">{project.name}</h2>
                <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
                  {project.description || 'No description provided for this project.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={project.status} />
                <PriorityBadge priority={project.priority} />
              </div>
            </div>

            <div className="flex flex-wrap gap-6 border-t border-slate-100 pt-4 text-sm text-slate-600">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-slate-400" />
                <span>
                  Start: <strong className="text-slate-800">{formatDate(project.startDate)}</strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-slate-400" />
                <span>
                  Deadline:{' '}
                  <strong className="text-slate-800">{formatDate(project.deadline)}</strong>
                </span>
              </div>
              <div>
                Progress:{' '}
                <strong className="text-brand-600">
                  {completedCount}/{tasks.length} tasks ({progress}%)
                </strong>
              </div>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-brand-600 transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Associated Tasks */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-900">Project Tasks ({tasks.length})</h3>
          <Link to={`/tasks/new?projectId=${project._id}`} className="btn-primary">
            <Plus className="h-4 w-4" />
            Add Task
          </Link>
        </div>

        {tasks.length === 0 ? (
          <EmptyState
            icon={CheckSquare}
            title="No tasks in this project"
            description="Break this project into actionable tasks to track progress."
            action={
              <Link to={`/tasks/new?projectId=${project._id}`} className="btn-primary">
                <Plus className="h-4 w-4" /> Add First Task
              </Link>
            }
          />
        ) : (
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Task</th>
                    <th className="px-5 py-3 font-medium">Priority</th>
                    <th className="px-5 py-3 font-medium">Due Date</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tasks.map((task) => {
                    const overdue = isOverdue(task.dueDate, task.status);
                    return (
                      <tr key={task._id} className="hover:bg-slate-50/80">
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-slate-900">{task.title}</p>
                          {task.description && (
                            <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                              {task.description}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <PriorityBadge priority={task.priority} />
                        </td>
                        <td
                          className={`px-5 py-3.5 whitespace-nowrap ${
                            overdue ? 'font-medium text-rose-600' : 'text-slate-600'
                          }`}
                        >
                          {formatDate(task.dueDate)}
                          {overdue && <span className="ml-1.5 text-xs">(Overdue)</span>}
                        </td>
                        <td className="px-5 py-3.5">
                          <select
                            value={task.status}
                            onChange={(e) => handleTaskStatusChange(task._id, e.target.value)}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 focus:border-brand-500 focus:outline-none"
                            aria-label={`Change status for ${task.title}`}
                          >
                            {TASK_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => setDeleteTaskTarget(task)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            aria-label={`Delete ${task.title}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        open={deleteProjectOpen}
        title="Delete Project"
        description={`Deleting "${project.name}" will permanently remove this project and all ${tasks.length} associated tasks.`}
        confirmText="Delete Project"
        loading={deletingProject}
        onConfirm={handleDeleteProject}
        onCancel={() => setDeleteProjectOpen(false)}
      />

      <ConfirmModal
        open={Boolean(deleteTaskTarget)}
        title="Delete Task"
        description={`Are you sure you want to delete "${deleteTaskTarget?.title}"?`}
        confirmText="Delete Task"
        loading={deletingTask}
        onConfirm={handleDeleteTask}
        onCancel={() => setDeleteTaskTarget(null)}
      />
    </div>
  );
};

export default ProjectDetailsPage;
