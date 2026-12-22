import React, { useMemo, useState } from 'react';
import { useLifeOS } from '../context/LifeOSContext';
import { CategoryDomain, PriorityLevel, TaskStatus } from '../types';

export function TasksScreen() {
  const {
    state,
    setActiveRoute,
    addTask,
    updateTask,
    toggleTaskComplete,
    toggleSubtask,
    addSubtask,
    addTaskComment,
    deleteTask,
  } = useLifeOS();

  const [viewMode, setViewMode] = useState<'List' | 'Kanban' | 'Timeline'>('List');
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'All' | PriorityLevel>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | TaskStatus>('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | CategoryDomain>('All');
  const [selectedTaskId, setSelectedTaskId] = useState<string>(state.tasks[0]?.id || '');
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const [commentDraft, setCommentDraft] = useState('');
  const [commentSaving, setCommentSaving] = useState(false);

  // Modal state (supports both Create and Edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<CategoryDomain>('Professional');
  const [newPriority, setNewPriority] = useState<PriorityLevel>('High');
  const [newProject, setNewProject] = useState('General');
  const [newDue, setNewDue] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const [newDuration, setNewDuration] = useState('1h 30m');
  const [newDesc, setNewDesc] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const projectOptions = useMemo(() => {
    const names = Array.from(new Set(['General', ...state.projects.map((p) => p.name)]));
    return names;
  }, [state.projects]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.tasks.filter((t) => {
      if (priorityFilter !== 'All' && t.priority !== priorityFilter) return false;
      if (statusFilter !== 'All' && t.status !== statusFilter) return false;
      if (categoryFilter !== 'All' && t.category !== categoryFilter) return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !t.project.toLowerCase().includes(q) &&
        !t.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [state.tasks, priorityFilter, statusFilter, categoryFilter, search]);

  const selectedTask = useMemo(
    () => state.tasks.find((t) => t.id === selectedTaskId) || filteredTasks[0] || state.tasks[0],
    [state.tasks, selectedTaskId, filteredTasks]
  );

  const urgentTasks = filteredTasks.filter(
    (t) => t.status !== 'Completed' && (t.priority === 'Urgent' || t.priority === 'High')
  );
  const upcomingTasks = filteredTasks.filter(
    (t) => t.status !== 'Completed' && t.priority !== 'Urgent' && t.priority !== 'High'
  );
  const completedTasks = filteredTasks.filter((t) => t.status === 'Completed');

  const taskSummary = useMemo(
    () => ({
      todo: state.tasks.filter((t) => t.status === 'To do').length,
      inProgress: state.tasks.filter((t) => t.status === 'In progress').length,
      completed: state.tasks.filter((t) => t.status === 'Completed').length,
      highUrgent: state.tasks.filter(
        (t) => t.status !== 'Completed' && (t.priority === 'Urgent' || t.priority === 'High')
      ).length,
    }),
    [state.tasks]
  );

  const hasActiveFilters =
    search.trim() !== '' || priorityFilter !== 'All' || statusFilter !== 'All' || categoryFilter !== 'All';

  const clearFilters = () => {
    setSearch('');
    setPriorityFilter('All');
    setStatusFilter('All');
    setCategoryFilter('All');
  };

  const openCreateTaskModal = () => {
    setEditingTaskId(null);
    setNewTitle('');
    setNewCategory('Professional');
    setNewPriority('High');
    setNewProject(projectOptions[0] || 'General');
    setNewDue(new Date(Date.now() + 86400000).toISOString().slice(0, 16));
    setNewDuration('1h 30m');
    setNewDesc('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditTaskModal = (task: (typeof state.tasks)[number]) => {
    setEditingTaskId(task.id);
    setNewTitle(task.title);
    setNewCategory(task.category);
    setNewPriority(task.priority);
    setNewProject(task.project || 'General');
    setNewDue(task.dueDateTime || new Date(Date.now() + 86400000).toISOString().slice(0, 16));
    setNewDuration(task.estimatedDuration || '1h');
    setNewDesc(task.description);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      setFormError('Please enter a task title.');
      return;
    }
    setSaving(true);
    setFormError(null);

    const res = editingTaskId
      ? await updateTask(editingTaskId, {
          title: newTitle.trim(),
          description: newDesc.trim() || 'Updated in Task Command Center.',
          category: newCategory,
          priority: newPriority,
          project: newProject,
          dueLabel: newDue ? newDue.replace('T', ' ') : 'Tomorrow',
          dueDateTime: newDue,
          estimatedDuration: newDuration.trim() || '1h',
          isTodayPriority: newPriority === 'Urgent' || newPriority === 'High',
        })
      : await addTask({
          title: newTitle.trim(),
          description: newDesc.trim() || 'Added in Task Command Center.',
          category: newCategory,
          priority: newPriority,
          status: 'To do',
          project: newProject,
          dueLabel: newDue ? newDue.replace('T', ' ') : 'Tomorrow',
          dueDateTime: newDue,
          estimatedDuration: newDuration.trim() || '1h',
          subtasks: [
            { id: `st-${Date.now()}-1`, title: 'Outline initial scope', completed: false },
            { id: `st-${Date.now()}-2`, title: 'Review & finalize deliverables', completed: false },
          ],
          comments: [],
          isTodayPriority: newPriority === 'Urgent' || newPriority === 'High',
        });

    setSaving(false);
    if (res.error) {
      setFormError(res.error);
      return;
    }

    setNewTitle('');
    setNewDesc('');
    setEditingTaskId(null);
    setModalOpen(false);
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !commentDraft.trim() || commentSaving) return;
    setCommentSaving(true);
    const res = await addTaskComment(selectedTask.id, commentDraft);
    setCommentSaving(false);
    if (!res.error) {
      setCommentDraft('');
    }
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !subtaskDraft.trim()) return;
    const res = await addSubtask(selectedTask.id, subtaskDraft);
    if (!res.error) {
      setSubtaskDraft('');
    }
  };

  const priorityBadge = (p: PriorityLevel) => {
    if (p === 'Urgent') return 'bg-error-container text-on-error-container';
    if (p === 'High') return 'bg-secondary-fixed text-on-secondary-fixed-variant';
    if (p === 'Medium') return 'bg-surface-container text-on-surface-variant';
    return 'bg-surface-container text-outline';
  };

  return (
    <div className="flex flex-col w-full">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-8">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[11px] font-medium text-primary uppercase tracking-wider">Workspace / Tasks</span>
            <span className="text-outline">/</span>
            <span className="text-[11px] font-medium text-on-surface-variant">Active Sprint</span>
          </div>
          <h1 className="font-display text-[28px] font-semibold text-on-surface tracking-tight">Task Command Center</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center bg-surface-container-low p-1 rounded-xl shadow-sm">
            {(['List', 'Kanban', 'Timeline'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`px-4 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  viewMode === mode
                    ? 'bg-surface-container-lowest text-on-surface shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {mode === 'List' ? 'List View' : mode}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={openCreateTaskModal}
            className="flex items-center gap-2 bg-primary hover:bg-primary/90 text-on-primary px-5 py-2.5 rounded-xl text-sm font-semibold shadow-[0_4px_20px_-2px_rgba(79,70,229,0.2)] transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl">add</span>
            <span>Create Task</span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-surface-container-lowest p-4 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.04)] flex items-center justify-between">
          <div>
            <div className="text-xs text-outline font-medium">To Do</div>
            <div className="font-display text-2xl font-semibold text-on-surface tabular-nums">{taskSummary.todo}</div>
          </div>
          <span className="material-symbols-outlined text-outline text-xl">radio_button_unchecked</span>
        </div>
        <div className="bg-surface-container-lowest p-4 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.04)] flex items-center justify-between">
          <div>
            <div className="text-xs text-outline font-medium">In Progress</div>
            <div className="font-display text-2xl font-semibold text-primary tabular-nums">{taskSummary.inProgress}</div>
          </div>
          <span className="material-symbols-outlined text-primary text-xl">pending_actions</span>
        </div>
        <div className="bg-surface-container-lowest p-4 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.04)] flex items-center justify-between">
          <div>
            <div className="text-xs text-outline font-medium">Completed</div>
            <div className="font-display text-2xl font-semibold text-emerald-600 tabular-nums">{taskSummary.completed}</div>
          </div>
          <span className="material-symbols-outlined text-emerald-600 text-xl">check_circle</span>
        </div>
        <div className="bg-surface-container-lowest p-4 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.04)] flex items-center justify-between">
          <div>
            <div className="text-xs text-outline font-medium">High / Urgent Open</div>
            <div className="font-display text-2xl font-semibold text-error tabular-nums">{taskSummary.highUrgent}</div>
          </div>
          <span className="material-symbols-outlined text-error text-xl">priority_high</span>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-surface-container-low rounded-xl p-4 mb-8 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="flex items-center gap-2 bg-surface-container-lowest px-4 py-2 rounded-lg flex-1 min-w-[220px] shadow-sm">
            <span className="material-symbols-outlined text-outline text-lg">search</span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks, projects, or notes..."
              className="bg-transparent border-none outline-none w-full text-sm text-on-surface placeholder:text-outline"
            />
          </div>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'All' | PriorityLevel)}
            className="bg-surface-container-lowest text-on-surface-variant text-xs font-medium px-4 py-2.5 rounded-lg outline-none cursor-pointer shadow-sm"
          >
            <option value="All">Priority: All</option>
            <option value="Urgent">Urgent</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | TaskStatus)}
            className="bg-surface-container-lowest text-on-surface-variant text-xs font-medium px-4 py-2.5 rounded-lg outline-none cursor-pointer shadow-sm"
          >
            <option value="All">Status: All</option>
            <option value="To do">To do</option>
            <option value="In progress">In progress</option>
            <option value="Completed">Completed</option>
          </select>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'All' | CategoryDomain)}
            className="bg-surface-container-lowest text-on-surface-variant text-xs font-medium px-4 py-2.5 rounded-lg outline-none cursor-pointer shadow-sm"
          >
            <option value="All">Category: All</option>
            <option value="Professional">Professional</option>
            <option value="Personal">Personal</option>
          </select>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-semibold text-primary hover:underline px-2 py-1 cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
        <span className="text-xs text-outline font-financial-tabular text-right">
          Showing {filteredTasks.length} of {state.tasks.length} tasks
        </span>
      </div>

      {/* Main Content */}
      {viewMode === 'List' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-8 items-start">
          <div className={`${sidebarVisible ? 'xl:col-span-2' : 'xl:col-span-3'} flex flex-col gap-5`}>
            {/* Urgent & In Progress */}
            <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-[0_4px_20px_-2px_rgba(79,70,229,0.04)]">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-error" />
                  <h2 className="font-display text-lg font-semibold text-on-surface">Urgent &amp; In Progress</h2>
                  <span className="bg-error-container text-on-error-container text-[11px] px-2 py-0.5 rounded-full font-financial-tabular font-semibold">
                    {urgentTasks.length}
                  </span>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                {urgentTasks.map((t) => {
                  const doneSubs = t.subtasks.filter((s) => s.completed).length;
                  const active = selectedTask?.id === t.id && sidebarVisible;
                  return (
                    <div
                      key={t.id}
                      onClick={() => {
                        setSelectedTaskId(t.id);
                        setSidebarVisible(true);
                      }}
                      className={`group flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl transition-all cursor-pointer ${
                        active ? 'bg-surface-container-low ring-1 ring-primary/30' : 'hover:bg-surface-container-low'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={t.status === 'Completed'}
                          onChange={(e) => {
                            e.stopPropagation();
                            toggleTaskComplete(t.id);
                          }}
                          className="w-5 h-5 rounded accent-primary cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <h3 className="font-display text-sm sm:text-base font-semibold text-on-surface group-hover:text-primary transition-colors truncate">
                              {t.title}
                            </h3>
                            <span
                              className={`text-[11px] font-semibold shrink-0 ${
                                t.priority === 'Urgent' ? 'text-error' : 'text-primary'
                              }`}
                            >
                              {t.priority}
                            </span>
                          </div>
                          <div className="text-xs text-on-surface-variant truncate">
                            {t.category} · {t.project} · <span className="font-financial-tabular">{t.estimatedDuration}</span> ·{' '}
                            <span className="text-primary font-financial-tabular">
                              {doneSubs}/{t.subtasks.length} subtasks
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="text-xs text-on-surface-variant font-financial-tabular shrink-0 self-start sm:self-center">
                        Due {t.dueLabel}
                      </div>
                    </div>
                  );
                })}
                {urgentTasks.length === 0 && (
                  <div className="py-5 text-center text-xs text-outline">
                    No urgent or high-priority tasks match your filters.{' '}
                    {hasActiveFilters && (
                      <button type="button" onClick={clearFilters} className="text-primary font-semibold hover:underline cursor-pointer">
                        Reset filters
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Upcoming & Scheduled */}
            <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-[0_4px_20px_-2px_rgba(79,70,229,0.04)]">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-secondary" />
                  <h2 className="font-display text-lg font-semibold text-on-surface">Upcoming &amp; Scheduled</h2>
                  <span className="text-xs text-outline font-financial-tabular font-semibold">
                    ({upcomingTasks.length})
                  </span>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                {upcomingTasks.map((t) => {
                  const doneSubs = t.subtasks.filter((s) => s.completed).length;
                  const active = selectedTask?.id === t.id && sidebarVisible;
                  return (
                    <div
                      key={t.id}
                      onClick={() => {
                        setSelectedTaskId(t.id);
                        setSidebarVisible(true);
                      }}
                      className={`group flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl transition-all cursor-pointer ${
                        active ? 'bg-surface-container-low ring-1 ring-primary/30' : 'hover:bg-surface-container-low'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={t.status === 'Completed'}
                          onChange={(e) => {
                            e.stopPropagation();
                            toggleTaskComplete(t.id);
                          }}
                          className="w-5 h-5 rounded accent-primary cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <h3 className="font-display text-sm sm:text-base font-semibold text-on-surface group-hover:text-primary transition-colors truncate">
                              {t.title}
                            </h3>
                            <span className="text-[11px] font-medium text-outline shrink-0">{t.priority}</span>
                          </div>
                          <div className="text-xs text-on-surface-variant truncate">
                            {t.category} · {t.project} · <span className="font-financial-tabular">{t.estimatedDuration}</span> ·{' '}
                            <span className="text-primary font-financial-tabular">
                              {doneSubs}/{t.subtasks.length} subtasks
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="text-xs text-on-surface-variant font-financial-tabular shrink-0 self-start sm:self-center">
                        Due {t.dueLabel}
                      </div>
                    </div>
                  );
                })}
                {upcomingTasks.length === 0 && (
                  <p className="text-xs text-outline py-4 text-center">No upcoming tasks in this view.</p>
                )}
              </div>
            </div>

            {/* Completed */}
            {completedTasks.length > 0 && (
              <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-[0_4px_20px_-2px_rgba(79,70,229,0.04)] opacity-85">
                <div className="flex items-center gap-2 mb-3">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  <h2 className="font-display text-lg font-semibold text-on-surface">Completed</h2>
                  <span className="bg-surface-container text-on-surface-variant text-[11px] px-2 py-0.5 rounded-full font-financial-tabular font-semibold">
                    {completedTasks.length}
                  </span>
                </div>
                <div className="flex flex-col gap-2">
                  {completedTasks.map((t) => (
                    <div
                      key={t.id}
                      onClick={() => {
                        setSelectedTaskId(t.id);
                        setSidebarVisible(true);
                      }}
                      className="flex items-center justify-between p-3.5 rounded-xl hover:bg-surface-container-low cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked
                          onChange={(e) => {
                            e.stopPropagation();
                            toggleTaskComplete(t.id);
                          }}
                          className="w-5 h-5 rounded accent-primary cursor-pointer shrink-0"
                        />
                        <span className="text-sm font-medium line-through text-outline truncate">{t.title}</span>
                      </div>
                      <span className="text-xs text-outline shrink-0">{t.project}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Sticky Task Details Sidebar */}
          {sidebarVisible && selectedTask && (
            <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex flex-col gap-5 sticky top-24">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold ${priorityBadge(selectedTask.priority)}`}>
                      {selectedTask.priority}
                    </span>
                    <span className="bg-primary-fixed text-on-primary-fixed-variant text-[11px] px-2.5 py-0.5 rounded-md font-medium">
                      {selectedTask.category}
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-semibold text-on-surface">{selectedTask.title}</h2>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditTaskModal(selectedTask)}
                    className="text-outline hover:text-primary p-1 rounded-lg hover:bg-surface-container-low cursor-pointer"
                    aria-label="Edit task"
                    title="Edit task"
                  >
                    <span className="material-symbols-outlined text-lg">edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSidebarVisible(false)}
                    className="text-outline hover:text-on-surface p-1 rounded-lg hover:bg-surface-container-low cursor-pointer"
                    aria-label="Close task details"
                  >
                    <span className="material-symbols-outlined">close</span>
                  </button>
                </div>
              </div>

              {/* Calendar link card */}
              <div className="bg-surface-container-low p-3.5 rounded-xl flex items-center justify-between border border-outline-variant/20">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-lg">event</span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-on-surface font-semibold">Scheduled Window</p>
                    <p className="text-xs text-on-surface-variant font-financial-tabular truncate">
                      {selectedTask.scheduledBlock || selectedTask.dueLabel}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveRoute('calendar')}
                  className="text-primary hover:underline text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Calendar
                </button>
              </div>

              {/* Status quick switcher */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs uppercase tracking-wider text-outline font-medium">Status</span>
                <select
                  value={selectedTask.status}
                  onChange={(e) => updateTask(selectedTask.id, { status: e.target.value as TaskStatus })}
                  className="bg-surface-container-low px-3 py-1.5 rounded-lg text-xs font-medium text-on-surface outline-none"
                >
                  <option value="To do">To do</option>
                  <option value="In progress">In progress</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>

              {/* Description */}
              <div>
                <h3 className="text-xs text-outline uppercase tracking-wider mb-1.5 font-medium">Description</h3>
                <p className="text-sm text-on-surface-variant leading-relaxed">{selectedTask.description}</p>
              </div>

              {/* Subtask Checklist */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-xs text-outline uppercase tracking-wider font-medium">Subtask Checklist</h3>
                  <span className="text-xs text-primary font-financial-tabular font-medium">
                    {selectedTask.subtasks.filter((s) => s.completed).length} of {selectedTask.subtasks.length} completed
                  </span>
                </div>
                <div className="flex flex-col gap-2 mb-3">
                  {selectedTask.subtasks.map((sub) => (
                    <label
                      key={sub.id}
                      className="flex items-center gap-2.5 text-sm text-on-surface cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={sub.completed}
                        onChange={() => toggleSubtask(selectedTask.id, sub.id)}
                        className="w-4 h-4 rounded accent-primary cursor-pointer"
                      />
                      <span className={sub.completed ? 'line-through text-outline' : ''}>{sub.title}</span>
                    </label>
                  ))}
                  {selectedTask.subtasks.length === 0 && (
                    <p className="text-xs text-outline">No subtasks yet. Add a step below.</p>
                  )}
                </div>
                <form onSubmit={handleAddSubtask} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={subtaskDraft}
                    onChange={(e) => setSubtaskDraft(e.target.value)}
                    placeholder="Add a subtask step..."
                    className="bg-surface-container-low border-none outline-none flex-1 px-3 py-1.5 rounded-lg text-xs text-on-surface placeholder:text-outline"
                  />
                  <button
                    type="submit"
                    disabled={!subtaskDraft.trim()}
                    className="px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-primary hover:text-on-primary text-xs font-semibold text-on-surface transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Add
                  </button>
                </form>
              </div>

              {/* Activity & Comments */}
              <div>
                <h3 className="text-xs text-outline uppercase tracking-wider mb-2.5 font-medium">
                  Activity &amp; Comments
                </h3>
                <div className="flex flex-col gap-3 mb-3 max-h-40 overflow-y-auto">
                  {selectedTask.comments.map((c) => (
                    <div key={c.id} className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-secondary-fixed text-on-secondary-fixed-variant flex items-center justify-center font-display text-xs font-semibold shrink-0">
                        {c.initials}
                      </div>
                      <div className="flex-1 bg-surface-container-low p-2.5 rounded-xl">
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-xs text-on-surface font-semibold">{c.author}</span>
                          <span className="text-[11px] text-outline font-financial-tabular">{c.timeAgo}</span>
                        </div>
                        <p className="text-xs text-on-surface-variant">{c.text}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleCommentSubmit} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={commentDraft}
                    onChange={(e) => setCommentDraft(e.target.value)}
                    disabled={commentSaving}
                    placeholder="Write a comment..."
                    className="bg-surface-container-low border-none outline-none flex-1 px-3.5 py-2 rounded-xl text-sm text-on-surface placeholder:text-outline"
                  />
                  <button
                    type="submit"
                    disabled={commentSaving || !commentDraft.trim()}
                    className="bg-primary text-on-primary p-2 rounded-xl hover:bg-primary/90 transition-colors cursor-pointer disabled:opacity-50"
                    aria-label="Send comment"
                  >
                    <span className="material-symbols-outlined text-base">send</span>
                  </button>
                </form>
              </div>

              <div className="pt-3 border-t border-surface-container flex justify-end">
                <button
                  type="button"
                  onClick={() => deleteTask(selectedTask.id)}
                  className="text-xs text-error font-medium hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">delete</span> Delete Task
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Kanban View */}
      {viewMode === 'Kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {(['To do', 'In progress', 'Completed'] as TaskStatus[]).map((col) => {
            const colTasks = filteredTasks.filter((t) => t.status === col);
            return (
              <div key={col} className="bg-surface-container-low rounded-2xl p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between px-1 mb-1">
                  <h3 className="font-display text-base font-semibold text-on-surface">{col}</h3>
                  <span className="text-xs text-outline font-semibold tabular-nums">{colTasks.length}</span>
                </div>
                {colTasks.length === 0 && (
                  <p className="text-xs text-outline text-center py-6">No tasks in {col}</p>
                )}
                {colTasks.map((t) => {
                  const nextStatus: TaskStatus | null =
                    t.status === 'To do' ? 'In progress' : t.status === 'In progress' ? 'Completed' : null;
                  const nextLabel = t.status === 'To do' ? 'Start' : t.status === 'In progress' ? 'Complete' : null;
                  return (
                    <div
                      key={t.id}
                      onClick={() => openEditTaskModal(t)}
                      className="bg-surface-container-lowest p-4 rounded-xl shadow-sm space-y-2.5 cursor-pointer hover:ring-1 hover:ring-primary/30 transition-all"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className={`px-2 py-0.5 rounded-full font-semibold ${priorityBadge(t.priority)}`}>
                          {t.priority}
                        </span>
                        <span className="text-outline tabular-nums">{t.dueLabel}</span>
                      </div>
                      <h4 className="font-display text-sm font-semibold text-on-surface">{t.title}</h4>
                      <div
                        className="flex items-center justify-between gap-2 pt-2 border-t border-surface-container text-xs"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="text-outline truncate">{t.project}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {nextStatus && nextLabel && (
                            <button
                              type="button"
                              onClick={() => updateTask(t.id, { status: nextStatus })}
                              className="px-2 py-1 rounded bg-primary/10 text-primary font-semibold text-[11px] hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
                            >
                              {nextLabel}
                            </button>
                          )}
                          <select
                            value={t.status}
                            onChange={(e) => updateTask(t.id, { status: e.target.value as TaskStatus })}
                            className="bg-surface-container-low px-2 py-1 rounded text-[11px] text-on-surface outline-none"
                          >
                            <option value="To do">To do</option>
                            <option value="In progress">In progress</option>
                            <option value="Completed">Completed</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {/* Timeline View */}
      {viewMode === 'Timeline' && (
        <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold text-on-surface">Execution Timeline</h2>
              <p className="text-xs text-outline">Progress is calculated from each task&apos;s subtask checklist</p>
            </div>
            <span className="text-xs text-outline tabular-nums">{filteredTasks.length} tasks</span>
          </div>
          {filteredTasks.length === 0 ? (
            <div className="py-8 text-center text-sm text-outline">
              No tasks match your filters.{' '}
              {hasActiveFilters && (
                <button type="button" onClick={clearFilters} className="text-primary font-semibold hover:underline cursor-pointer">
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTasks.map((t) => {
                const total = t.subtasks.length;
                const done = t.status === 'Completed' ? total : t.subtasks.filter((s) => s.completed).length;
                const pct = t.status === 'Completed' ? 100 : total > 0 ? Math.round((done / total) * 100) : 0;
                return (
                  <div
                    key={t.id}
                    onClick={() => openEditTaskModal(t)}
                    className="p-4 rounded-xl bg-surface-container-low hover:bg-surface-container transition-colors flex flex-col sm:flex-row sm:items-center gap-4 cursor-pointer"
                  >
                    <div className="sm:w-72 shrink-0">
                      <div className="text-sm font-semibold text-on-surface truncate">{t.title}</div>
                      <div className="text-xs text-outline truncate">
                        {t.status} · {t.project} · {t.dueLabel} · {t.estimatedDuration}
                      </div>
                    </div>
                    <div className="flex-1">
                      <div className="w-full h-2.5 bg-surface-container-high rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            t.status === 'Completed' ? 'bg-emerald-500' : 'bg-primary'
                          }`}
                          style={{ width: `${Math.max(8, pct)}%` }}
                        />
                      </div>
                    </div>
                    <div className="text-xs font-semibold font-financial-tabular text-primary w-28 text-right shrink-0">
                      {pct}% ({done}/{total})
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Task Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-inverse-surface/40 backdrop-blur-sm p-4">
          <div className="bg-surface-container-lowest w-full max-w-2xl rounded-3xl p-6 sm:p-8 shadow-2xl border border-outline-variant/20">
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-display text-xl font-semibold text-on-surface">
                {editingTaskId ? 'Edit Task' : 'Create New Task'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-outline hover:text-on-surface p-1.5 rounded-lg hover:bg-surface-container-low"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            {formError && (
              <div className="mb-4 px-4 py-3 rounded-xl bg-error-container text-on-error-container text-xs font-medium flex items-center gap-2">
                <span className="material-symbols-outlined text-base">error</span>
                <span>{formError}</span>
              </div>
            )}
            <form onSubmit={handleSaveTask} className="flex flex-col gap-4">
              <div>
                <label className="block text-xs text-on-surface-variant mb-1 font-semibold">Task Title</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Redesign mobile onboarding flow"
                  className="w-full bg-surface-container-low px-4 py-3 rounded-xl border-none outline-none text-sm text-on-surface"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-on-surface-variant mb-1 font-semibold">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as CategoryDomain)}
                    className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface outline-none"
                  >
                    <option value="Professional">Professional</option>
                    <option value="Personal">Personal</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-on-surface-variant mb-1 font-semibold">Priority</label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as PriorityLevel)}
                    className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface outline-none"
                  >
                    <option value="Urgent">Urgent</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-on-surface-variant mb-1 font-semibold">Project</label>
                  <select
                    value={newProject}
                    onChange={(e) => setNewProject(e.target.value)}
                    className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface outline-none"
                  >
                    {projectOptions.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-on-surface-variant mb-1 font-semibold">Due Date &amp; Time</label>
                  <input
                    type="datetime-local"
                    value={newDue}
                    onChange={(e) => setNewDue(e.target.value)}
                    className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface font-financial-tabular outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-on-surface-variant mb-1 font-semibold">Estimated Duration</label>
                  <input
                    type="text"
                    value={newDuration}
                    onChange={(e) => setNewDuration(e.target.value)}
                    placeholder="e.g. 1h 30m"
                    className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface font-financial-tabular outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-on-surface-variant mb-1 font-semibold">Description</label>
                <textarea
                  rows={3}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Add detailed notes, links, or criteria..."
                  className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface resize-none outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-3 mt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl text-on-surface-variant hover:bg-surface-container-low text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-on-primary text-sm font-semibold shadow-md cursor-pointer disabled:opacity-60 flex items-center gap-2"
                >
                  {saving && (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>{saving ? 'Saving...' : editingTaskId ? 'Update Task' : 'Save Task'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
