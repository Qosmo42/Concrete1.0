import React, { useMemo, useState } from 'react';
import { useLifeOS } from '../context/LifeOSContext';
import { getSignedFileUrl, isStorageFilePath } from '../lib/supabaseStorage';
import { CategoryDomain, ProjectStatus } from '../types';

export function ProjectsScreen() {
  const {
    state,
    addProject,
    updateProject,
    toggleProjectTask,
    addProjectTask,
    archiveProject,
    deleteProject,
  } = useLifeOS();

  const [tab, setTab] = useState<'all' | 'Active' | 'Completed' | 'Archived'>('all');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [drawerProjectId, setDrawerProjectId] = useState<string | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [addingTask, setAddingTask] = useState(false);
  const [addingTaskSaving, setAddingTaskSaving] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [projName, setProjName] = useState('');
  const [projCat, setProjCat] = useState<CategoryDomain>('Professional');
  const [projDesc, setProjDesc] = useState('');
  const [projDeadline, setProjDeadline] = useState(() =>
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const counts = useMemo(() => {
    const totalTasks = state.projects.reduce((s, p) => s + p.totalTasks, 0);
    const doneTasks = state.projects.reduce((s, p) => s + p.completedTasks, 0);
    return {
      all: state.projects.length,
      Active: state.projects.filter((p) => p.status === 'Active').length,
      Completed: state.projects.filter((p) => p.status === 'Completed').length,
      Archived: state.projects.filter((p) => p.status === 'Archived').length,
      overallPct: totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0,
    };
  }, [state.projects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.projects.filter((p) => {
      if (tab !== 'all' && p.status !== tab) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.description.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [state.projects, tab, search]);

  const drawerProject = useMemo(
    () => state.projects.find((p) => p.id === drawerProjectId) || null,
    [state.projects, drawerProjectId]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim()) {
      setFormError('Please enter a project name.');
      return;
    }
    setSaving(true);
    setFormError(null);
    const res = await addProject({
      name: projName.trim(),
      description: projDesc.trim() || 'Strategic workspace initiative.',
      category: projCat,
      status: 'Active',
      deadline: projDeadline || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      totalTasks: 2,
      completedTasks: 0,
      resourceName: `${projName.trim().replace(/\s+/g, '_')}_Brief.pdf`,
      tasks: [
        { id: `pt-${Date.now()}-1`, title: 'Define scope & key milestones', completed: false },
        { id: `pt-${Date.now()}-2`, title: 'Align timeline & stakeholders', completed: false },
      ],
    });
    setSaving(false);
    if (res.error) {
      setFormError(res.error);
      return;
    }
    setProjName('');
    setProjDesc('');
    setCreateOpen(false);
  };

  const handleDownloadResource = async (filenameOrPath: string) => {
    if (isStorageFilePath(filenameOrPath)) {
      const signed = await getSignedFileUrl(filenameOrPath);
      if (signed.error || !signed.url) {
        setToastMsg(signed.error || 'Unable to download project file.');
        setTimeout(() => setToastMsg(null), 2500);
        return;
      }
      const a = document.createElement('a');
      a.href = signed.url;
      a.download = filenameOrPath.split('/').pop() || 'project-resource';
      a.click();
      setToastMsg(`Downloaded ${a.download}`);
      setTimeout(() => setToastMsg(null), 2500);
      return;
    }

    const content = `LifeOS Project Resource Brief: ${filenameOrPath}\nGenerated for ${state.profile.firstName} ${state.profile.lastName}\n`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filenameOrPath.endsWith('.pdf') ? filenameOrPath.replace('.pdf', '.txt') : filenameOrPath;
    a.click();
    URL.revokeObjectURL(url);
    setToastMsg(`Downloaded ${filenameOrPath}`);
    setTimeout(() => setToastMsg(null), 2500);
  };

  const handleArchive = async (id: string) => {
    const res = await archiveProject(id);
    if (!res.error) {
      setDrawerProjectId(null);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await deleteProject(id);
    if (!res.error) {
      setDrawerProjectId(null);
    }
  };

  return (
    <div className="flex flex-col w-full">
      {toastMsg && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-primary-fixed text-on-primary-fixed text-sm font-medium flex items-center justify-between">
          <span>{toastMsg}</span>
          <button type="button" onClick={() => setToastMsg(null)}>
            <span className="material-symbols-outlined text-sm">close</span>
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-on-surface mb-1">Projects Management</h1>
          <p className="text-sm text-on-surface-variant">
            Organize your personal and professional initiatives in one structured workspace.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="flex items-center gap-2 bg-primary text-on-primary px-5 py-3 rounded-xl text-sm font-semibold hover:bg-primary/90 transition-all shadow-[0_4px_20px_-2px_rgba(79,70,229,0.2)] cursor-pointer self-start md:self-auto"
        >
          <span className="material-symbols-outlined text-lg">add</span>
          <span>Create Project</span>
        </button>
      </div>

      {/* 4-Metric Summary Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-surface-container-lowest p-4 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.04)] flex items-center justify-between">
          <div>
            <div className="text-xs text-outline font-medium">Active Projects</div>
            <div className="font-display text-2xl font-semibold text-on-surface tabular-nums">{counts.Active}</div>
          </div>
          <span className="material-symbols-outlined text-emerald-600 text-xl">rocket_launch</span>
        </div>
        <div className="bg-surface-container-lowest p-4 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.04)] flex items-center justify-between">
          <div>
            <div className="text-xs text-outline font-medium">Completed</div>
            <div className="font-display text-2xl font-semibold text-primary tabular-nums">{counts.Completed}</div>
          </div>
          <span className="material-symbols-outlined text-primary text-xl">task_alt</span>
        </div>
        <div className="bg-surface-container-lowest p-4 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.04)] flex items-center justify-between">
          <div>
            <div className="text-xs text-outline font-medium">Archived</div>
            <div className="font-display text-2xl font-semibold text-on-surface-variant tabular-nums">{counts.Archived}</div>
          </div>
          <span className="material-symbols-outlined text-outline text-xl">inventory_2</span>
        </div>
        <div className="bg-surface-container-lowest p-4 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.04)] flex items-center justify-between">
          <div>
            <div className="text-xs text-outline font-medium">Overall Task Progress</div>
            <div className="font-display text-2xl font-semibold text-on-surface tabular-nums">{counts.overallPct}%</div>
          </div>
          <span className="material-symbols-outlined text-secondary text-xl">donut_large</span>
        </div>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 mb-8 bg-surface-container-low p-4 rounded-2xl shadow-sm">
        <div className="flex flex-wrap items-center gap-1 bg-surface-container-lowest p-1 rounded-xl">
          {(
            [
              { id: 'all', label: `All Projects (${counts.all})` },
              { id: 'Active', label: `Active (${counts.Active})` },
              { id: 'Completed', label: `Completed (${counts.Completed})` },
              { id: 'Archived', label: `Archived (${counts.Archived})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                tab === t.id
                  ? 'bg-primary-container text-on-primary-container font-semibold'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-surface-container-lowest px-3.5 py-2 rounded-xl flex-1 lg:w-72">
            <span className="material-symbols-outlined text-outline text-lg">search</span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects..."
              className="bg-transparent border-none outline-none w-full text-sm text-on-surface placeholder:text-outline"
            />
          </div>
          <div className="flex items-center gap-1 bg-surface-container-lowest p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-2 rounded-lg transition-all cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-primary-container text-on-primary-container'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
              aria-label="Grid view"
            >
              <span className="material-symbols-outlined text-lg">grid_view</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`p-2 rounded-lg transition-all cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-primary-container text-on-primary-container'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
              aria-label="List view"
            >
              <span className="material-symbols-outlined text-lg">view_list</span>
            </button>
          </div>
        </div>
      </div>

      {/* Projects Grid / List */}
      {filtered.length === 0 ? (
        <div className="bg-surface-container-lowest p-10 rounded-2xl text-center mb-8 shadow-[0_4px_20px_-2px_rgba(79,70,229,0.04)]">
          <p className="text-sm text-on-surface-variant mb-3">No projects match your current filter.</p>
          <div className="flex items-center justify-center gap-3">
            {(tab !== 'all' || search.trim() !== '') && (
              <button
                type="button"
                onClick={() => {
                  setTab('all');
                  setSearch('');
                }}
                className="px-4 py-2 rounded-xl bg-surface-container text-on-surface text-xs font-semibold cursor-pointer"
              >
                Reset Filters
              </button>
            )}
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
            >
              + Create Project
            </button>
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
          {filtered.map((proj) => {
            const pct = proj.totalTasks > 0 ? Math.round((proj.completedTasks / proj.totalTasks) * 100) : 0;
            return (
              <div
                key={proj.id}
                onClick={() => setDrawerProjectId(proj.id)}
                className="bg-surface-container-lowest p-6 rounded-2xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] hover:shadow-[0_8px_30px_-4px_rgba(79,70,229,0.12)] transition-all flex flex-col justify-between cursor-pointer group"
              >
                <div>
                  <div className="flex items-center justify-between text-xs mb-3">
                    <span
                      className={`font-semibold ${
                        proj.category === 'Professional' ? 'text-primary' : 'text-tertiary'
                      }`}
                    >
                      {proj.category}
                    </span>
                    <span className="text-outline font-medium">{proj.status}</span>
                  </div>
                  <h3 className="font-display text-lg font-semibold text-on-surface group-hover:text-primary transition-colors mb-1.5">
                    {proj.name}
                  </h3>
                  <p className="text-[13px] text-on-surface-variant line-clamp-2 mb-5">{proj.description}</p>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[13px] mb-1.5">
                    <span className="text-on-surface-variant">Progress</span>
                    <span className="font-semibold text-on-surface tabular-nums">
                      {proj.completedTasks}/{proj.totalTasks} Tasks ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-surface-container rounded-full overflow-hidden mb-4">
                    <div
                      className={`h-full rounded-full transition-all ${
                        proj.status === 'Completed' ? 'bg-emerald-500' : 'bg-primary'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-outline pt-3 border-t border-surface-container">
                    <span className="flex items-center gap-1">
                      <span className="material-symbols-outlined text-sm">calendar_today</span>
                      {proj.status === 'Completed' ? `Completed ${proj.deadline}` : `Due ${proj.deadline}`}
                    </span>
                    <span className="font-medium text-primary">Open Details →</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-surface-container-lowest rounded-2xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] overflow-x-auto mb-8">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low text-xs uppercase tracking-wider text-on-surface-variant">
                <th className="py-3.5 px-5 font-semibold">Project</th>
                <th className="py-3.5 px-5 font-semibold">Category</th>
                <th className="py-3.5 px-5 font-semibold">Status</th>
                <th className="py-3.5 px-5 font-semibold">Progress</th>
                <th className="py-3.5 px-5 font-semibold">Deadline</th>
                <th className="py-3.5 px-5 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container text-sm">
              {filtered.map((proj) => {
                const pct = proj.totalTasks > 0 ? Math.round((proj.completedTasks / proj.totalTasks) * 100) : 0;
                return (
                  <tr
                    key={proj.id}
                    onClick={() => setDrawerProjectId(proj.id)}
                    className="hover:bg-surface-container-low/70 cursor-pointer transition-colors"
                  >
                    <td className="py-4 px-5 max-w-xs">
                      <div className="font-semibold text-on-surface truncate">{proj.name}</div>
                      <div className="text-xs text-outline truncate">{proj.description}</div>
                    </td>
                    <td className="py-4 px-5 text-xs font-medium text-on-surface-variant">{proj.category}</td>
                    <td className="py-4 px-5 text-xs font-semibold text-on-surface">{proj.status}</td>
                    <td className="py-4 px-5 min-w-[160px]">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 bg-surface-container rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${proj.status === 'Completed' ? 'bg-emerald-500' : 'bg-primary'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-xs font-semibold tabular-nums text-on-surface-variant">
                          {proj.completedTasks}/{proj.totalTasks}
                        </span>
                      </div>
                    </td>
                    <td className="py-4 px-5 text-xs text-outline tabular-nums">{proj.deadline}</td>
                    <td className="py-4 px-5 text-right text-xs font-semibold text-primary">Open →</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Slide-Over Project Detail Drawer */}
      {drawerProject && (
        <>
          <div
            className="fixed inset-0 bg-inverse-surface/40 backdrop-blur-sm z-50"
            onClick={() => setDrawerProjectId(null)}
          />
          <div className="fixed top-0 right-0 h-full w-full max-w-xl bg-surface-container-lowest z-50 shadow-2xl flex flex-col">
            <div className="p-6 bg-surface-container-low flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold text-primary">{drawerProject.category}</span>
                <select
                  value={drawerProject.status}
                  onChange={(e) =>
                    updateProject(drawerProject.id, { status: e.target.value as ProjectStatus })
                  }
                  aria-label="Project Status"
                  className="bg-surface-container-lowest px-3 py-1 rounded-lg text-xs font-semibold text-on-surface outline-none cursor-pointer"
                >
                  <option value="Active">Active</option>
                  <option value="Completed">Completed</option>
                  <option value="Archived">Archived</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => setDrawerProjectId(null)}
                className="p-1.5 rounded-full hover:bg-surface-container text-on-surface-variant cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 sm:p-8 flex flex-col gap-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-on-surface mb-1">{drawerProject.name}</h2>
                <p className="text-sm text-on-surface-variant">{drawerProject.description}</p>
              </div>

              {(() => {
                const pct =
                  drawerProject.totalTasks > 0
                    ? Math.round((drawerProject.completedTasks / drawerProject.totalTasks) * 100)
                    : 0;
                return (
                  <div className="bg-surface-container-low p-5 rounded-2xl flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-base font-semibold text-on-surface">Overall Progress</span>
                      <span className="font-display text-base font-semibold text-primary tabular-nums">{pct}%</span>
                    </div>
                    <div className="w-full h-3 bg-surface-container rounded-full overflow-hidden">
                      <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex items-center justify-between text-xs text-on-surface-variant pt-1">
                      <span className="flex items-center gap-1">
                        <span className="material-symbols-outlined text-sm">calendar_today</span> Deadline:{' '}
                        <strong className="text-on-surface">{drawerProject.deadline}</strong>
                      </span>
                      <span className="flex items-center gap-1 tabular-nums">
                        <span className="material-symbols-outlined text-sm">task_alt</span> {drawerProject.completedTasks} of{' '}
                        {drawerProject.totalTasks} completed
                      </span>
                    </div>
                  </div>
                );
              })()}

              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-display text-base font-semibold text-on-surface">Associated Tasks</h3>
                  <button
                    type="button"
                    onClick={() => setAddingTask((v) => !v)}
                    className="text-xs text-primary font-semibold hover:underline cursor-pointer"
                  >
                    + Add Task
                  </button>
                </div>

                {addingTask && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!newTaskTitle.trim() || addingTaskSaving) return;
                      setAddingTaskSaving(true);
                      const res = await addProjectTask(drawerProject.id, newTaskTitle);
                      setAddingTaskSaving(false);
                      if (!res.error) {
                        setNewTaskTitle('');
                        setAddingTask(false);
                      }
                    }}
                    className="flex gap-2 mb-3"
                  >
                    <input
                      type="text"
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      disabled={addingTaskSaving}
                      placeholder="New project task..."
                      className="flex-1 bg-surface-container-low px-3.5 py-2 rounded-xl text-sm text-on-surface outline-none focus:ring-2 focus:ring-primary"
                    />
                    <button
                      type="submit"
                      disabled={addingTaskSaving || !newTaskTitle.trim()}
                      className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {addingTaskSaving ? 'Adding...' : 'Add'}
                    </button>
                  </form>
                )}

                <div className="flex flex-col gap-2">
                  {drawerProject.tasks.map((t) => (
                    <label
                      key={t.id}
                      className="flex items-center gap-3 bg-surface-container-low p-3.5 rounded-xl cursor-pointer hover:bg-surface-container transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={t.completed}
                        onChange={() => toggleProjectTask(drawerProject.id, t.id)}
                        className="w-4 h-4 rounded accent-primary cursor-pointer"
                      />
                      <span className={`text-sm ${t.completed ? 'line-through text-outline' : 'text-on-surface'}`}>
                        {t.title}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-display text-base font-semibold text-on-surface">Project Brief &amp; Export</h3>
                </div>
                <div className="flex flex-wrap items-center gap-3 p-4 bg-surface-container-low rounded-xl">
                  <span className="material-symbols-outlined text-primary">description</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-on-surface truncate">{drawerProject.resourceName}</p>
                    <p className="text-xs text-outline">Download local text summary for this project</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadResource(drawerProject.resourceName)}
                    className="px-3 py-1.5 rounded-lg bg-primary-container text-on-primary-container text-xs font-semibold hover:opacity-90 cursor-pointer flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined text-sm">download</span>
                    <span>Download Brief</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="p-5 bg-surface-container-low flex items-center justify-between border-t border-surface-container">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleArchive(drawerProject.id)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-on-surface-variant text-xs font-semibold hover:bg-surface-container transition-all cursor-pointer"
                >
                  <span className="material-symbols-outlined text-lg">archive</span>
                  <span>Archive</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(drawerProject.id)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-error text-xs font-semibold hover:bg-error-container/20 transition-all cursor-pointer"
                >
                  <span className="material-symbols-outlined text-lg">delete</span>
                  <span>Delete</span>
                </button>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setDrawerProjectId(null)}
                  className="px-4 py-2 rounded-xl text-on-surface-variant text-xs font-medium hover:bg-surface-container cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerProjectId(null)}
                  className="bg-primary text-on-primary px-5 py-2 rounded-xl text-xs font-semibold hover:bg-primary/90 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Create Project Modal */}
      {createOpen && (
        <div className="fixed inset-0 bg-inverse-surface/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest w-full max-w-lg p-6 sm:p-8 rounded-2xl shadow-2xl border border-outline-variant/20">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-xl font-semibold text-on-surface">Create New Project</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-full hover:bg-surface-container text-on-surface-variant"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <form onSubmit={handleCreate} className="flex flex-col gap-4">
              {formError && (
                <div className="px-4 py-3 rounded-xl bg-error-container text-on-error-container text-xs font-medium flex items-center gap-2">
                  <span className="material-symbols-outlined text-base">error</span>
                  <span>{formError}</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Project Name</label>
                <input
                  type="text"
                  required
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  placeholder="e.g., Mobile App Refactor"
                  className="w-full bg-surface-container-low p-3 rounded-xl text-sm text-on-surface outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Category</label>
                <select
                  value={projCat}
                  onChange={(e) => setProjCat(e.target.value as CategoryDomain)}
                  className="w-full bg-surface-container-low p-3 rounded-xl text-sm text-on-surface outline-none"
                >
                  <option value="Professional">Professional</option>
                  <option value="Personal">Personal</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Description</label>
                <textarea
                  rows={3}
                  value={projDesc}
                  onChange={(e) => setProjDesc(e.target.value)}
                  placeholder="Briefly describe the objective..."
                  className="w-full bg-surface-container-low p-3 rounded-xl text-sm text-on-surface outline-none resize-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Target Deadline</label>
                <input
                  type="date"
                  value={projDeadline}
                  onChange={(e) => setProjDeadline(e.target.value)}
                  className="w-full bg-surface-container-low p-3 rounded-xl text-sm text-on-surface outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setCreateOpen(false)}
                  className="px-5 py-2.5 rounded-xl text-on-surface-variant text-sm font-medium hover:bg-surface-container cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-primary text-on-primary px-6 py-2.5 rounded-xl text-sm font-semibold hover:bg-primary/90 cursor-pointer disabled:opacity-60 flex items-center gap-2"
                >
                  {saving && (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>{saving ? 'Creating...' : 'Create Project'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
