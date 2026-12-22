import { useMemo, useState } from 'react';
import {
  Award,
  Download,
  Edit3,
  Eye,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { GroupInfo, StudentResult, SubjectMark } from '../types';
import {
  computeResultSummary,
  createId,
  exportResultsCsv,
  formatDateDisplay,
} from '../store';

interface ResultPageProps {
  results: StudentResult[];
  groupInfo: GroupInfo;
  onSaveResult: (result: StudentResult) => void;
  onDeleteResult: (id: string) => void;
}

export function ResultPage({ results, groupInfo, onSaveResult, onDeleteResult }: ResultPageProps) {
  const [viewMode, setViewMode] = useState<'lookup' | 'manage'>('lookup');
  const [lookupQuery, setLookupQuery] = useState('');
  const [manageQuery, setManageQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Published' | 'Draft'>('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StudentResult | null>(null);
  const [viewingCard, setViewingCard] = useState<StudentResult | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [rollNo, setRollNo] = useState('');
  const [studentName, setStudentName] = useState('');
  const [fatherOrGuardianName, setFatherOrGuardianName] = useState('');
  const [groupClass, setGroupClass] = useState('');
  const [term, setTerm] = useState('');
  const [examDate, setExamDate] = useState('');
  const [remarks, setRemarks] = useState('');
  const [status, setStatus] = useState<'Published' | 'Draft'>('Published');
  const [subjects, setSubjects] = useState<SubjectMark[]>([]);
  const [formError, setFormError] = useState('');

  const publishedResults = useMemo(
    () => results.filter((r) => r.status === 'Published'),
    [results]
  );

  const lookupMatches = useMemo(() => {
    const q = lookupQuery.trim().toLowerCase();
    if (!q) return [];
    return publishedResults.filter(
      (r) =>
        r.rollNo.toLowerCase().includes(q) ||
        r.studentName.toLowerCase().includes(q)
    );
  }, [publishedResults, lookupQuery]);

  const filteredManage = useMemo(() => {
    const q = manageQuery.trim().toLowerCase();
    return results.filter((r) => {
      if (statusFilter !== 'All' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.rollNo.toLowerCase().includes(q) ||
        r.studentName.toLowerCase().includes(q) ||
        r.groupClass.toLowerCase().includes(q) ||
        r.term.toLowerCase().includes(q)
      );
    });
  }, [results, statusFilter, manageQuery]);

  const liveSummary = useMemo(() => computeResultSummary(subjects), [subjects]);

  const openCreate = () => {
    setEditing(null);
    setRollNo('');
    setStudentName('');
    setFatherOrGuardianName('');
    setGroupClass('');
    setTerm('');
    setExamDate('');
    setRemarks('');
    setStatus('Published');
    setSubjects([{ id: createId(), subject: '', obtained: 0, total: 100 }]);
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (r: StudentResult) => {
    setEditing(r);
    setRollNo(r.rollNo);
    setStudentName(r.studentName);
    setFatherOrGuardianName(r.fatherOrGuardianName);
    setGroupClass(r.groupClass);
    setTerm(r.term);
    setExamDate(r.examDate);
    setRemarks(r.remarks);
    setStatus(r.status);
    setSubjects(
      r.subjects.length > 0
        ? r.subjects.map((s) => ({ ...s }))
        : [{ id: createId(), subject: '', obtained: 0, total: 100 }]
    );
    setFormError('');
    setModalOpen(true);
  };

  const addSubjectRow = () => {
    setSubjects((prev) => [...prev, { id: createId(), subject: '', obtained: 0, total: 100 }]);
  };

  const updateSubjectRow = (
    id: string,
    field: 'subject' | 'obtained' | 'total',
    value: string
  ) => {
    setSubjects((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        if (field === 'subject') return { ...row, subject: value };
        const parsed = parseFloat(value);
        const safe = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
        return { ...row, [field]: safe };
      })
    );
  };

  const removeSubjectRow = (id: string) => {
    setSubjects((prev) => prev.filter((row) => row.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanRoll = rollNo.trim();
    const cleanName = studentName.trim();
    if (!cleanRoll || !cleanName) {
      setFormError('Roll Number and Student Name are required.');
      return;
    }
    const cleanSubjects = subjects
      .filter((s) => s.subject.trim().length > 0)
      .map((s) => ({
        id: s.id,
        subject: s.subject.trim(),
        obtained: Math.max(0, s.obtained),
        total: Math.max(0, s.total),
      }));
    if (cleanSubjects.length === 0) {
      setFormError('Please add at least one subject with marks.');
      return;
    }
    setFormError('');
    onSaveResult({
      id: editing ? editing.id : createId(),
      rollNo: cleanRoll,
      studentName: cleanName,
      fatherOrGuardianName: fatherOrGuardianName.trim(),
      groupClass: groupClass.trim(),
      term: term.trim(),
      examDate,
      subjects: cleanSubjects,
      remarks: remarks.trim(),
      status,
      createdAt: editing ? editing.createdAt : new Date().toISOString(),
    });
    setModalOpen(false);
    setViewMode('manage');
  };

  const handleToggleStatus = (r: StudentResult) => {
    onSaveResult({
      ...r,
      status: r.status === 'Published' ? 'Draft' : 'Published',
    });
  };

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10 sm:py-12 space-y-10">
      {/* Page Header */}
      <section className="no-print border-b border-[#F5F1E8]/15 pb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium tracking-wider text-[#D5B16C]">
            Fatmiyah Girl Scout (Open) Group (Regd.)
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#F5F1E8]">
            Result
          </h1>
          <p className="text-sm sm:text-base text-[#D6DFD8] leading-relaxed">
            Search published results by roll number or student name, record examination marks, and
            print official result cards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {results.length > 0 ? (
            <button
              type="button"
              onClick={() => exportResultsCsv(results)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#F5F1E8] bg-[#0C3F2B] hover:bg-[#135138] border border-[#F5F1E8]/20 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#D5B16C]" />
              <span>Export CSV</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Result</span>
          </button>
        </div>
      </section>

      {/* Mode Switcher */}
      <div className="no-print flex items-center justify-between gap-4 flex-wrap">
        <div
          role="tablist"
          aria-label="Result view mode"
          className="flex items-center gap-1 p-1 rounded-md bg-[#041E14] border border-[#F5F1E8]/10"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'lookup'}
            onClick={() => setViewMode('lookup')}
            className={`px-4 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'lookup'
                ? 'bg-[#0C3F2B] text-[#D5B16C]'
                : 'text-[#D6DFD8] hover:text-[#F5F1E8]'
            }`}
          >
            Result Lookup
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'manage'}
            onClick={() => setViewMode('manage')}
            className={`px-4 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'manage'
                ? 'bg-[#0C3F2B] text-[#D5B16C]'
                : 'text-[#D6DFD8] hover:text-[#F5F1E8]'
            }`}
          >
            All Results ({results.length})
          </button>
        </div>
      </div>

      {/* LOOKUP VIEW */}
      {viewMode === 'lookup' ? (
        <section className="no-print space-y-8">
          <div className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg p-6 sm:p-8 space-y-5">
            <div className="space-y-1">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F1E8]">
                Check Official Result
              </h2>
              <p className="text-sm text-[#D6DFD8]">
                Enter a student roll number or name to display their published result card.
              </p>
            </div>

            <div className="relative max-w-xl">
              <Search
                className="w-4 h-4 text-[#98B0A1] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                placeholder="Search by Roll No or Student Name"
                aria-label="Search published results"
                className="w-full pl-11 pr-4 py-3 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/25 text-[#F5F1E8] placeholder-[#98B0A1]/80 focus:border-[#D5B16C]"
              />
            </div>
          </div>

          {publishedResults.length === 0 ? (
            <div className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg px-6 py-14 text-center space-y-4">
              <Award className="w-9 h-9 mx-auto text-[#D5B16C]/70 stroke-[1.25]" aria-hidden="true" />
              <h3 className="font-display text-2xl font-semibold text-[#F5F1E8]">
                No results published yet
              </h3>
              <p className="text-sm text-[#D6DFD8] max-w-md mx-auto">
                Add student examination results and set their status to Published so parents and
                scouts can look them up here.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={openCreate}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add First Result</span>
                </button>
              </div>
            </div>
          ) : lookupQuery.trim().length === 0 ? (
            <div className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg px-6 py-10 text-center space-y-2">
              <p className="text-sm text-[#D6DFD8]">
                <span className="font-mono-tabular text-[#D5B16C]">{publishedResults.length}</span>{' '}
                published {publishedResults.length === 1 ? 'result is' : 'results are'} available.
                Enter a roll number or name above to view.
              </p>
            </div>
          ) : lookupMatches.length === 0 ? (
            <div className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg px-6 py-10 text-center space-y-2">
              <p className="text-base font-medium text-[#F5F1E8]">
                No published result found for &ldquo;{lookupQuery.trim()}&rdquo;
              </p>
              <p className="text-xs text-[#98B0A1]">
                Please check the spelling or roll number and try again.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {lookupMatches.map((r) => {
                const summary = computeResultSummary(r.subjects);
                return (
                  <article
                    key={r.id}
                    className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg p-6 flex flex-col justify-between space-y-5"
                  >
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-[#D5B16C]">
                        <span className="font-mono-tabular">Roll No: {r.rollNo}</span>
                        {r.term ? (
                          <>
                            <span aria-hidden="true" className="mx-2 text-[#F5F1E8]/30">
                              ·
                            </span>
                            <span className="text-[#D6DFD8]">{r.term}</span>
                          </>
                        ) : null}
                      </div>
                      <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F1E8]">
                        {r.studentName}
                      </h3>
                      <p className="text-sm text-[#98B0A1]">
                        {[r.fatherOrGuardianName && `D/O ${r.fatherOrGuardianName}`, r.groupClass]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>

                    <dl className="grid grid-cols-3 gap-4 border-y border-[#F5F1E8]/10 py-4 text-sm">
                      <div>
                        <dt className="text-xs text-[#98B0A1]">Marks</dt>
                        <dd className="font-mono-tabular text-[#F5F1E8] mt-0.5">
                          {summary.obtainedTotal} / {summary.maxTotal}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[#98B0A1]">Percentage</dt>
                        <dd className="font-mono-tabular text-[#D5B16C] mt-0.5">
                          {summary.percentage.toFixed(1)}%
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[#98B0A1]">Grade</dt>
                        <dd className="text-[#F5F1E8] mt-0.5 text-xs font-medium">
                          {summary.grade}
                        </dd>
                      </div>
                    </dl>

                    <button
                      type="button"
                      onClick={() => setViewingCard(r)}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                      <span>View &amp; Print Result Card</span>
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        /* MANAGE VIEW */
        <section className="no-print space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 rounded-md bg-[#041E14] border border-[#F5F1E8]/10 w-fit">
              {(['All', 'Published', 'Draft'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    statusFilter === st
                      ? 'bg-[#0C3F2B] text-[#D5B16C]'
                      : 'text-[#D6DFD8] hover:text-[#F5F1E8]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                className="w-4 h-4 text-[#98B0A1] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={manageQuery}
                onChange={(e) => setManageQuery(e.target.value)}
                placeholder="Filter by roll no, name, or term"
                aria-label="Filter results"
                className="w-full pl-10 pr-4 py-2 text-sm rounded-md bg-[#041E14] border border-[#F5F1E8]/15 text-[#F5F1E8] placeholder-[#98B0A1]/80 focus:border-[#D5B16C]"
              />
            </div>
          </div>

          {results.length === 0 ? (
            <div className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg px-6 py-16 text-center space-y-4">
              <Award className="w-9 h-9 mx-auto text-[#D5B16C]/70 stroke-[1.25]" aria-hidden="true" />
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F1E8]">
                No student results recorded
              </h2>
              <p className="text-sm text-[#D6DFD8] max-w-md mx-auto">
                Click Add Result to create a student marks sheet with automatic total, percentage,
                and grade calculation.
              </p>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add First Result</span>
              </button>
            </div>
          ) : filteredManage.length === 0 ? (
            <div className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg px-6 py-10 text-center text-sm text-[#D6DFD8]">
              No results match your current filter.
            </div>
          ) : (
            <div className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg overflow-x-auto">
              <table className="w-full text-left text-sm min-w-[760px]">
                <thead className="border-b border-[#F5F1E8]/15 text-xs font-medium text-[#98B0A1]">
                  <tr>
                    <th className="py-3.5 px-5">Roll No</th>
                    <th className="py-3.5 px-4">Student Name</th>
                    <th className="py-3.5 px-4">Group / Term</th>
                    <th className="py-3.5 px-4 text-right">Marks</th>
                    <th className="py-3.5 px-4 text-right">Percent</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F5F1E8]/10">
                  {filteredManage.map((r) => {
                    const summary = computeResultSummary(r.subjects);
                    return (
                      <tr key={r.id} className="hover:bg-[#135138]/40 transition-colors">
                        <td className="py-3.5 px-5 font-mono-tabular text-[#D5B16C] whitespace-nowrap">
                          {r.rollNo}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-[#F5F1E8]">{r.studentName}</td>
                        <td className="py-3.5 px-4 text-[#D6DFD8]">
                          {[r.groupClass, r.term].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono-tabular text-right text-[#F5F1E8] whitespace-nowrap">
                          {summary.obtainedTotal}/{summary.maxTotal}
                        </td>
                        <td className="py-3.5 px-4 font-mono-tabular text-right text-[#D5B16C] whitespace-nowrap">
                          {summary.percentage.toFixed(1)}%
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(r)}
                            className={`text-xs font-medium underline-offset-4 hover:underline cursor-pointer ${
                              r.status === 'Published' ? 'text-[#D5B16C]' : 'text-[#98B0A1]'
                            }`}
                          >
                            {r.status}
                          </button>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingCard(r)}
                              aria-label={`View result card for ${r.studentName}`}
                              className="p-2 text-[#D6DFD8] hover:text-[#D5B16C] rounded hover:bg-[#073121] transition-colors cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(r)}
                              aria-label={`Edit result for ${r.studentName}`}
                              className="p-2 text-[#D6DFD8] hover:text-[#F5F1E8] rounded hover:bg-[#073121] transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeletingId((cur) => (cur === r.id ? null : r.id))
                              }
                              aria-label={`Delete result for ${r.studentName}`}
                              className="p-2 text-[#D6DFD8] hover:text-[#D46A6A] rounded hover:bg-[#073121] transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                          {deletingId === r.id ? (
                            <div className="mt-2 flex items-center justify-end gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteResult(r.id);
                                  setDeletingId(null);
                                }}
                                className="px-2.5 py-1 rounded bg-[#A83232] text-[#F5F1E8] font-medium cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingId(null)}
                                className="px-2.5 py-1 rounded border border-[#F5F1E8]/20 text-[#D6DFD8] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Add / Edit Result Modal */}
      {modalOpen ? (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="result-modal-title"
        >
          <div
            className="absolute inset-0 bg-[#041E14]/80 backdrop-blur-[2px]"
            onClick={() => setModalOpen(false)}
          />
          <form
            onSubmit={handleSubmit}
            className="relative z-10 w-full max-w-2xl bg-[#0C3F2B] border border-[#F5F1E8]/20 rounded-lg overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#F5F1E8]/15 flex items-center justify-between">
              <h2
                id="result-modal-title"
                className="font-display text-2xl font-semibold text-[#F5F1E8]"
              >
                {editing ? 'Edit Student Result' : 'Add Student Result'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 text-[#D6DFD8] hover:text-[#F5F1E8] rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[74vh] overflow-y-auto">
              {formError ? (
                <div className="px-4 py-2.5 rounded-md border border-[#A83232]/60 bg-[#3B1515]/50 text-xs text-[#F5C2C2]">
                  {formError}
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Roll Number <span className="text-[#D46A6A]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={rollNo}
                    onChange={(e) => setRollNo(e.target.value)}
                    placeholder="e.g. FGS-001"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] font-mono-tabular focus:border-[#D5B16C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Student Name <span className="text-[#D46A6A]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Full name"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] focus:border-[#D5B16C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Father / Guardian Name
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={fatherOrGuardianName}
                    onChange={(e) => setFatherOrGuardianName(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] focus:border-[#D5B16C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Group / Class
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={groupClass}
                    onChange={(e) => setGroupClass(e.target.value)}
                    placeholder="e.g. Junior / Senior / Diniyiat Level"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] focus:border-[#D5B16C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Term / Session
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={term}
                    onChange={(e) => setTerm(e.target.value)}
                    placeholder="e.g. Annual"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] focus:border-[#D5B16C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Exam Date
                  </label>
                  <input
                    type="date"
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] font-mono-tabular focus:border-[#D5B16C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'Published' | 'Draft')}
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] focus:border-[#D5B16C]"
                  >
                    <option value="Published" className="bg-[#073121]">
                      Published
                    </option>
                    <option value="Draft" className="bg-[#073121]">
                      Draft
                    </option>
                  </select>
                </div>
              </div>

              {/* Dynamic Subjects */}
              <div className="space-y-3 pt-2 border-t border-[#F5F1E8]/15">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#F5F1E8]">Subjects &amp; Marks</h3>
                  <button
                    type="button"
                    onClick={addSubjectRow}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#D5B16C] hover:text-[#E2C280] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Subject</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {subjects.map((row) => (
                    <div key={row.id} className="grid grid-cols-12 gap-2.5 items-center">
                      <input
                        type="text"
                        maxLength={120}
                        value={row.subject}
                        onChange={(e) => updateSubjectRow(row.id, 'subject', e.target.value)}
                        placeholder="Subject name (e.g. Diniyiat, Qirat)"
                        className="col-span-6 px-3 py-2 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                      />
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        value={row.obtained}
                        onChange={(e) => updateSubjectRow(row.id, 'obtained', e.target.value)}
                        aria-label="Obtained marks"
                        placeholder="Obtained"
                        className="col-span-2 px-2.5 py-2 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] font-mono-tabular text-right focus:border-[#D5B16C]"
                      />
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        value={row.total}
                        onChange={(e) => updateSubjectRow(row.id, 'total', e.target.value)}
                        aria-label="Total marks"
                        placeholder="Total"
                        className="col-span-3 px-2.5 py-2 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] font-mono-tabular text-right focus:border-[#D5B16C]"
                      />
                      <button
                        type="button"
                        onClick={() => removeSubjectRow(row.id)}
                        disabled={subjects.length <= 1}
                        aria-label="Remove subject row"
                        className="col-span-1 p-2 text-[#98B0A1] hover:text-[#D46A6A] disabled:opacity-30 cursor-pointer flex justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#D6DFD8] border-t border-[#F5F1E8]/10">
                  <span>
                    Total:{' '}
                    <strong className="font-mono-tabular text-[#F5F1E8]">
                      {liveSummary.obtainedTotal} / {liveSummary.maxTotal}
                    </strong>
                  </span>
                  <span>
                    Percentage:{' '}
                    <strong className="font-mono-tabular text-[#D5B16C]">
                      {liveSummary.percentage.toFixed(1)}%
                    </strong>
                  </span>
                  <span>
                    Grade: <strong className="text-[#F5F1E8]">{liveSummary.grade}</strong>
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">Remarks</label>
                <textarea
                  rows={2}
                  maxLength={600}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Optional teacher or coordinator remarks"
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#F5F1E8]/15 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-[#D6DFD8] hover:text-[#F5F1E8] border border-[#F5F1E8]/20 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md cursor-pointer"
              >
                {editing ? 'Update Result' : 'Save Result'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Printable Official Result Card Modal */}
      {viewingCard ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="result-card-title"
        >
          <div
            className="no-print absolute inset-0 bg-[#041E14]/85 backdrop-blur-[2px]"
            onClick={() => setViewingCard(null)}
          />
          <div className="print-sheet relative z-10 w-full max-w-2xl bg-[#073121] border border-[#D5B16C]/50 rounded-lg overflow-hidden max-h-[90vh] flex flex-col">
            <div className="no-print px-6 py-3.5 border-b border-[#F5F1E8]/15 bg-[#0C3F2B] flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-[#D5B16C]">Official Result Card</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingCard(null)}
                  aria-label="Close result card"
                  className="p-1.5 text-[#D6DFD8] hover:text-[#F5F1E8] rounded-md cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-7 sm:p-9 overflow-y-auto space-y-6">
              <div className="text-center space-y-1.5 pb-5 border-b border-[#F5F1E8]/20">
                <h2
                  id="result-card-title"
                  className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F1E8]"
                >
                  Fatmiyah Girl Scout (Open) Group (Regd.)
                </h2>
                {groupInfo.registrationNumber ? (
                  <p className="text-xs font-mono-tabular text-[#D5B16C]">
                    Reg. No: {groupInfo.registrationNumber}
                  </p>
                ) : null}
                <p className="text-sm text-[#D6DFD8]">
                  Statement of Marks{viewingCard.term ? ` · ${viewingCard.term}` : ''}
                </p>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-sm">
                <div className="flex justify-between gap-2 border-b border-[#F5F1E8]/10 pb-2">
                  <dt className="text-[#98B0A1]">Roll Number</dt>
                  <dd className="font-mono-tabular font-medium text-[#D5B16C]">
                    {viewingCard.rollNo}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-[#F5F1E8]/10 pb-2">
                  <dt className="text-[#98B0A1]">Student Name</dt>
                  <dd className="font-medium text-[#F5F1E8]">{viewingCard.studentName}</dd>
                </div>
                {viewingCard.fatherOrGuardianName ? (
                  <div className="flex justify-between gap-2 border-b border-[#F5F1E8]/10 pb-2">
                    <dt className="text-[#98B0A1]">Father / Guardian</dt>
                    <dd className="text-[#F5F1E8]">{viewingCard.fatherOrGuardianName}</dd>
                  </div>
                ) : null}
                {viewingCard.groupClass ? (
                  <div className="flex justify-between gap-2 border-b border-[#F5F1E8]/10 pb-2">
                    <dt className="text-[#98B0A1]">Group / Class</dt>
                    <dd className="text-[#F5F1E8]">{viewingCard.groupClass}</dd>
                  </div>
                ) : null}
                {viewingCard.examDate ? (
                  <div className="flex justify-between gap-2 border-b border-[#F5F1E8]/10 pb-2">
                    <dt className="text-[#98B0A1]">Exam Date</dt>
                    <dd className="font-mono-tabular text-[#F5F1E8]">
                      {formatDateDisplay(viewingCard.examDate)}
                    </dd>
                  </div>
                ) : null}
              </dl>

              <table className="w-full text-sm border border-[#F5F1E8]/15">
                <thead className="bg-[#0C3F2B] border-b border-[#F5F1E8]/15 text-xs text-[#D6DFD8]">
                  <tr>
                    <th className="py-2.5 px-4 text-left">Subject</th>
                    <th className="py-2.5 px-4 text-right">Total Marks</th>
                    <th className="py-2.5 px-4 text-right">Obtained Marks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F5F1E8]/10">
                  {viewingCard.subjects.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 px-4 text-[#F5F1E8]">{s.subject}</td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular text-[#D6DFD8]">
                        {s.total}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular text-[#F5F1E8]">
                        {s.obtained}
                      </td>
                    </tr>
                  ))}
                </tbody>
                {(() => {
                  const summary = computeResultSummary(viewingCard.subjects);
                  return (
                    <tfoot className="bg-[#0C3F2B] border-t border-[#F5F1E8]/20 font-semibold">
                      <tr>
                        <td className="py-3 px-4 text-[#F5F1E8]">Grand Total</td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-[#D6DFD8]">
                          {summary.maxTotal}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-[#D5B16C]">
                          {summary.obtainedTotal}
                        </td>
                      </tr>
                    </tfoot>
                  );
                })()}
              </table>

              {(() => {
                const summary = computeResultSummary(viewingCard.subjects);
                return (
                  <div className="grid grid-cols-2 gap-4 border-t border-[#F5F1E8]/15 pt-4 text-sm">
                    <div>
                      <span className="text-xs text-[#98B0A1] block">Percentage</span>
                      <span className="font-mono-tabular text-xl font-semibold text-[#D5B16C]">
                        {summary.percentage.toFixed(1)}%
                      </span>
                    </div>
                    <div>
                      <span className="text-xs text-[#98B0A1] block">Result / Grade</span>
                      <span className="text-base font-semibold text-[#F5F1E8]">
                        {summary.grade}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {viewingCard.remarks ? (
                <div className="text-sm border-t border-[#F5F1E8]/15 pt-4">
                  <span className="text-xs text-[#98B0A1] block mb-1">Remarks</span>
                  <p className="text-[#D6DFD8] leading-relaxed">{viewingCard.remarks}</p>
                </div>
              ) : null}

              <div className="pt-8 flex items-end justify-between text-xs text-[#98B0A1]">
                <span>Fatmiyah Girl Scout (Open) Group (Regd.)</span>
                <span className="border-t border-[#F5F1E8]/30 pt-1.5 px-6 text-center">
                  Coordinator Signature
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
