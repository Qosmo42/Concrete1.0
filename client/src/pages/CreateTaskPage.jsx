import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FolderKanban, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import {
  extractApiError,
  TASK_PRIORITIES,
  TASK_STATUSES,
  toDateInputValue,
} from '../utils/helpers';

const CreateTaskPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselectedProjectId = searchParams.get('projectId') || '';

  const [projects, setProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState({});

  const defaultDue = toDateInputValue(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    projectId: preselectedProjectId,
    priority: 'Medium',
    status: 'To Do',
    dueDate: defaultDue,
  });

  useEffect(() => {
    const fetchProjects = async () => {
      try {
        const { data } = await api.get('/projects', { params: { limit: 100 } });
        const list = data.projects || [];
        setProjects(list);
        if (!preselectedProjectId && list.length > 0) {
          setFormData((prev) => ({ ...prev, projectId: list[0]._id }));
        }
      } catch (error) {
        toast.error(extractApiError(error, 'Failed to load projects.'));
      } finally {
        setLoadingProjects(false);
      }
    };
    fetchProjects();
  }, [preselectedProjectId]);

  const validate = () => {
    const next = {};
    if (!formData.title.trim() || formData.title.trim().length < 2) {
      next.title = 'Task title must be at least 2 characters.';
    }
    if (!formData.projectId) {
      next.projectId = 'Please select a project.';
    }
    if (!formData.dueDate) {
      next.dueDate = 'Due date is required.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    try {
      await api.post('/tasks', {
        ...formData,
        title: formData.title.trim(),
        description: formData.description.trim(),
      });
      toast.success('Task created successfully!');
      if (preselectedProjectId) {
        navigate(`/projects/${preselectedProjectId}`);
      } else {
        navigate('/tasks');
      }
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to create task.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingProjects) {
    return <LoadingSpinner label="Loading projects..." />;
  }

  if (projects.length === 0) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <Link
          to="/tasks"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Tasks
        </Link>
        <EmptyState
          icon={FolderKanban}
          title="Create a project first"
          description="Every task belongs to a project. Create your first project before adding tasks."
          action={
            <Link to="/projects/new" className="btn-primary">
              <Plus className="h-4 w-4" /> Create Project
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        to={preselectedProjectId ? `/projects/${preselectedProjectId}` : '/tasks'}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </Link>

      <div className="card p-6 sm:p-8">
        <h2 className="text-xl font-bold tracking-tight text-slate-900">Create New Task</h2>
        <p className="mt-1 text-sm text-slate-500">
          Assign this task to a project and define its priority and deadline.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
          <div>
            <label htmlFor="title" className="label-text">
              Task Title *
            </label>
            <input
              id="title"
              name="title"
              type="text"
              value={formData.title}
              onChange={handleChange}
              placeholder="e.g., Implement JWT refresh middleware"
              className="input-field"
            />
            {errors.title && <p className="mt-1 text-xs text-rose-600">{errors.title}</p>}
          </div>

          <div>
            <label htmlFor="description" className="label-text">
              Description
            </label>
            <textarea
              id="description"
              name="description"
              rows={4}
              value={formData.description}
              onChange={handleChange}
              placeholder="Include acceptance criteria, notes, or technical details..."
              className="input-field resize-y"
            />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="projectId" className="label-text">
                Project *
              </label>
              <select
                id="projectId"
                name="projectId"
                value={formData.projectId}
                onChange={handleChange}
                className="input-field"
              >
                {projects.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {errors.projectId && <p className="mt-1 text-xs text-rose-600">{errors.projectId}</p>}
            </div>

            <div>
              <label htmlFor="dueDate" className="label-text">
                Due Date *
              </label>
              <input
                id="dueDate"
                name="dueDate"
                type="date"
                value={formData.dueDate}
                onChange={handleChange}
                className="input-field"
              />
              {errors.dueDate && <p className="mt-1 text-xs text-rose-600">{errors.dueDate}</p>}
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="priority" className="label-text">
                Priority
              </label>
              <select
                id="priority"
                name="priority"
                value={formData.priority}
                onChange={handleChange}
                className="input-field"
              >
                {TASK_PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="status" className="label-text">
                Status
              </label>
              <select
                id="status"
                name="status"
                value={formData.status}
                onChange={handleChange}
                className="input-field"
              >
                {TASK_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-5">
            <Link
              to={preselectedProjectId ? `/projects/${preselectedProjectId}` : '/tasks'}
              className="btn-secondary"
            >
              Cancel
            </Link>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Creating...' : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateTaskPage;
