import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, FolderKanban, Plus, Search, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import ConfirmModal from '../components/ConfirmModal';
import { PriorityBadge, StatusBadge } from '../components/Badges';
import { extractApiError, formatDate, PROJECT_STATUSES } from '../utils/helpers';

const ProjectsPage = () => {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchProjects = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (statusFilter) params.status = statusFilter;
      if (search.trim()) params.search = search.trim();
      const { data } = await api.get('/projects', { params });
      setProjects(data.projects || []);
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to load projects.'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchProjects();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchProjects]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/projects/${deleteTarget._id}`);
      setProjects((prev) => prev.filter((p) => p._id !== deleteTarget._id));
      toast.success('Project deleted successfully.');
      setDeleteTarget(null);
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to delete project.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Projects</h2>
          <p className="mt-1 text-sm text-slate-500">
            Organize your software initiatives and monitor progress across deadlines.
          </p>
        </div>
        <Link to="/projects/new" className="btn-primary">
          <Plus className="h-4 w-4" />
          <span>Create Project</span>
        </Link>
      </div>

      {/* Filters */}
      <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects by name..."
            className="input-field pl-10"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field sm:w-48"
          aria-label="Filter projects by status"
        >
          <option value="">All Statuses</option>
          {PROJECT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading projects..." />
      ) : projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title={search || statusFilter ? 'No matching projects' : 'No projects yet'}
          description={
            search || statusFilter
              ? 'Try adjusting your search or status filter.'
              : 'Create your first development project to start organizing tasks.'
          }
          action={
            search || statusFilter ? (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('');
                }}
                className="btn-secondary"
              >
                Clear filters
              </button>
            ) : (
              <Link to="/projects/new" className="btn-primary">
                <Plus className="h-4 w-4" /> Create Project
              </Link>
            )
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => {
            const progress =
              project.taskCount > 0
                ? Math.round((project.completedTaskCount / project.taskCount) * 100)
                : 0;

            return (
              <div
                key={project._id}
                className="card flex flex-col p-5 transition hover:shadow-card"
              >
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/projects/${project._id}`}
                    className="text-base font-semibold text-slate-900 hover:text-brand-600"
                  >
                    {project.name}
                  </Link>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(project)}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    aria-label={`Delete ${project.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <p className="mt-2 line-clamp-2 flex-1 text-sm text-slate-500">
                  {project.description || 'No description provided.'}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <StatusBadge status={project.status} />
                  <PriorityBadge priority={project.priority} />
                </div>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>
                      Tasks: {project.completedTaskCount}/{project.taskCount}
                    </span>
                    <span className="font-medium text-slate-700">{progress}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-brand-600 transition-all"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" />
                    Due {formatDate(project.deadline)}
                  </span>
                  <Link
                    to={`/projects/${project._id}`}
                    className="font-semibold text-brand-600 hover:text-brand-700"
                  >
                    View details →
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Project"
        description={`Are you sure you want to delete "${deleteTarget?.name}"? All tasks assigned to this project will also be permanently removed.`}
        confirmText="Delete Project"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

export default ProjectsPage;
