export const PROJECT_STATUSES = ['Planning', 'Active', 'Completed', 'On Hold'];
export const PROJECT_PRIORITIES = ['Low', 'Medium', 'High'];

export const TASK_STATUSES = ['To Do', 'In Progress', 'Completed'];
export const TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];

export const formatDate = (dateValue) => {
  if (!dateValue) return '—';
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

export const toDateInputValue = (dateValue) => {
  if (!dateValue) return '';
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().split('T')[0];
};

export const isOverdue = (dueDate, status) => {
  if (!dueDate || status === 'Completed') return false;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return new Date(dueDate) < startOfToday;
};

export const getStatusBadgeClass = (status) => {
  const map = {
    Planning: 'bg-slate-100 text-slate-700 border-slate-200',
    Active: 'bg-brand-50 text-brand-700 border-brand-200',
    Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'On Hold': 'bg-amber-50 text-amber-700 border-amber-200',
    'To Do': 'bg-slate-100 text-slate-700 border-slate-200',
    'In Progress': 'bg-sky-50 text-sky-700 border-sky-200',
  };
  return map[status] || 'bg-slate-100 text-slate-700 border-slate-200';
};

export const getPriorityBadgeClass = (priority) => {
  const map = {
    Low: 'bg-slate-100 text-slate-600 border-slate-200',
    Medium: 'bg-blue-50 text-blue-700 border-blue-200',
    High: 'bg-amber-50 text-amber-700 border-amber-200',
    Critical: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  return map[priority] || 'bg-slate-100 text-slate-600 border-slate-200';
};

export const getInitials = (name = '') => {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'DT';
};

export const extractApiError = (error, fallback = 'Something went wrong. Please try again.') => {
  return error?.response?.data?.message || error?.message || fallback;
};
