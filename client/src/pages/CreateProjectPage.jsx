import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import {
  extractApiError,
  PROJECT_PRIORITIES,
  PROJECT_STATUSES,
  toDateInputValue,
} from '../utils/helpers';

const CreateProjectPage = () => {
  const navigate = useNavigate();
  const today = toDateInputValue(new Date());
  const nextMonth = toDateInputValue(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    startDate: today,
    deadline: nextMonth,
    status: 'Planning',
    priority: 'Medium',
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const next = {};
    if (!formData.name.trim() || formData.name.trim().length < 2) {
      next.name = 'Project name must be at least 2 characters.';
    }
    if (!formData.startDate) next.startDate = 'Start date is required.';
    if (!formData.deadline) next.deadline = 'Deadline is required.';
    if (
      formData.startDate &&
      formData.deadline &&
      new Date(formData.deadline) < new Date(formData.startDate)
    ) {
      next.deadline = 'Deadline cannot be earlier than the start date.';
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
      const { data } = await api.post('/projects', {
        ...formData,
        name: formData.name.trim(),
        description: formData.description.trim(),
      });
      toast.success('Project created successfully!');
      navigate(`/projects/${data.project._id}`);
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to create project.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        to="/projects"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Projects
      </Link>

      <div className="card p-6 sm:p-8">
        <h2 className="text-xl font-bold tracking-tight text-slate-900">Create New Project</h2>
        <p className="mt-1 text-sm text-slate-500">
          Set the scope, timeline, and priority for your development project.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
          <div>
            <label htmlFor="name" className="label-text">
              Project Name *
            </label>
            <input
              id="name"
              name="name"
              type="text"
              value={formData.name}
              onChange={handleChange}
              placeholder="e.g., E-Commerce REST API"
              className="input-field"
            />
            {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name}</p>}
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
              placeholder="Outline goals, tech stack, or key deliverables..."
              className="input-field resize-y"
            />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="startDate" className="label-text">
                Start Date *
              </label>
              <input
                id="startDate"
                name="startDate"
                type="date"
                value={formData.startDate}
                onChange={handleChange}
                className="input-field"
              />
              {errors.startDate && <p className="mt-1 text-xs text-rose-600">{errors.startDate}</p>}
            </div>

            <div>
              <label htmlFor="deadline" className="label-text">
                Deadline *
              </label>
              <input
                id="deadline"
                name="deadline"
                type="date"
                value={formData.deadline}
                onChange={handleChange}
                className="input-field"
              />
              {errors.deadline && <p className="mt-1 text-xs text-rose-600">{errors.deadline}</p>}
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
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
                {PROJECT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>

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
                {PROJECT_PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-5">
            <Link to="/projects" className="btn-secondary">
              Cancel
            </Link>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateProjectPage;
