import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Clock,
  FolderKanban,
  ListTodo,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import toast from 'react-hot-toast';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import StatCard from '../components/StatCard';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import { PriorityBadge, StatusBadge } from '../components/Badges';
import { extractApiError, formatDate } from '../utils/helpers';

const PIE_COLORS = ['#64748b', '#0ea5e9', '#10b981'];
const BAR_COLORS = {
  Low: '#94a3b8',
  Medium: '#3b82f6',
  High: '#f59e0b',
  Critical: '#ef4444',
};

const DashboardPage = () => {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchDashboard = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await api.get('/dashboard/stats');
        setData(res.data);
      } catch (err) {
        const msg = extractApiError(err, 'Failed to load dashboard metrics.');
        setError(msg);
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    };
    fetchDashboard();
  }, []);

  if (loading) {
    return <LoadingSpinner label="Loading dashboard metrics..." />;
  }

  if (error) {
    return (
      <EmptyState
        icon={AlertCircle}
        title="Unable to load dashboard"
        description={error}
        action={
          <button type="button" onClick={() => window.location.reload()} className="btn-primary">
            Retry
          </button>
        }
      />
    );
  }

  const { stats, charts, recentProjects, upcomingDeadlines } = data;
  const hasTasks = stats.totalTasks > 0;

  return (
    <div className="space-y-6">
      {/* Greeting header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Welcome back, {user?.name?.split(' ')[0] || 'Developer'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Here is a live overview of your projects, tasks, and upcoming deadlines.
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-soft">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
            <TrendingUp className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Completion Rate</p>
            <p className="text-lg font-bold text-slate-900">{stats.completionPercentage}%</p>
          </div>
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          title="Total Projects"
          value={stats.totalProjects}
          subtitle="Active & planned workspaces"
          icon={FolderKanban}
          accent="brand"
        />
        <StatCard
          title="Total Tasks"
          value={stats.totalTasks}
          subtitle={`${stats.completionPercentage}% completed overall`}
          icon={CheckSquare}
          accent="slate"
        />
        <StatCard
          title="Completed Tasks"
          value={stats.completedTasks}
          subtitle="Finished deliverables"
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatCard
          title="In Progress"
          value={stats.inProgressTasks}
          subtitle="Currently active tasks"
          icon={Clock}
          accent="sky"
        />
        <StatCard
          title="Pending (To Do)"
          value={stats.pendingTasks}
          subtitle="Queued for execution"
          icon={ListTodo}
          accent="amber"
        />
        <StatCard
          title="Overdue Tasks"
          value={stats.overdueTasks}
          subtitle="Past due & not completed"
          icon={AlertCircle}
          accent="rose"
        />
      </div>

      {/* Progress bar banner */}
      <div className="card p-5">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="font-semibold text-slate-800">Overall Task Progress</span>
          <span className="font-semibold text-brand-600">
            {stats.completedTasks} / {stats.totalTasks} completed ({stats.completionPercentage}%)
          </span>
        </div>
        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-brand-600 transition-all duration-500"
            style={{ width: `${stats.completionPercentage}%` }}
          />
        </div>
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-6">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-slate-900">Tasks by Status</h3>
            <p className="text-xs text-slate-500">Distribution of your current workload</p>
          </div>
          {hasTasks ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={charts.taskStatusBreakdown}
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={88}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {charts.taskStatusBreakdown.map((entry, idx) => (
                      <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-500">
              Create your first task to see status distribution.
            </div>
          )}
          <div className="mt-2 flex flex-wrap justify-center gap-4 text-xs text-slate-600">
            {charts.taskStatusBreakdown.map((item, idx) => (
              <div key={item.name} className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                />
                <span>
                  {item.name}: <strong>{item.value}</strong>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-6">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-slate-900">Tasks by Priority</h3>
            <p className="text-xs text-slate-500">Urgency breakdown across all projects</p>
          </div>
          {hasTasks ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.taskPriorityBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={52}>
                    {charts.taskPriorityBreakdown.map((entry) => (
                      <Cell key={entry.name} fill={BAR_COLORS[entry.name] || '#6366f1'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-500">
              Task priorities will appear here once you add tasks.
            </div>
          )}
        </div>
      </div>

      {/* Recent projects & upcoming deadlines */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Recent Projects</h3>
              <p className="text-xs text-slate-500">Latest workspaces you created</p>
            </div>
            <Link
              to="/projects"
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {recentProjects.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500">
              No projects yet.{' '}
              <Link to="/projects/new" className="font-semibold text-brand-600 hover:underline">
                Create your first project
              </Link>
              .
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentProjects.map((project) => {
                const progress =
                  project.taskCount > 0
                    ? Math.round((project.completedTaskCount / project.taskCount) * 100)
                    : 0;
                return (
                  <li key={project._id}>
                    <Link
                      to={`/projects/${project._id}`}
                      className="block px-6 py-4 transition hover:bg-slate-50"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {project.name}
                        </p>
                        <StatusBadge status={project.status} />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                        <span>
                          {project.completedTaskCount}/{project.taskCount} tasks done ({progress}%)
                        </span>
                        <span>Due {formatDate(project.deadline)}</span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Upcoming Deadlines</h3>
              <p className="text-xs text-slate-500">Next open tasks due soon</p>
            </div>
            <Link
              to="/tasks"
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {upcomingDeadlines.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500">
              <CalendarClock className="mx-auto mb-2 h-6 w-6 text-slate-400" />
              No upcoming open deadlines right now.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {upcomingDeadlines.map((task) => (
                <li key={task._id} className="px-6 py-4 transition hover:bg-slate-50">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{task.title}</p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {task.projectId?.name || 'Unassigned Project'}
                      </p>
                    </div>
                    <PriorityBadge priority={task.priority} />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                    <StatusBadge status={task.status} />
                    <span>Due {formatDate(task.dueDate)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;
