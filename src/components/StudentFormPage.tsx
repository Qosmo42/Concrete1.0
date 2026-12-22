import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  ExternalLink,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ClassLevel, StudentRegistration } from '../types';
import {
  CLASS_LEVELS,
  createId,
  exportRegistrationsCsv,
  formatDateDisplay,
  getEmbeddableGoogleFormUrl,
  isSafeUrl,
  STUDENT_PROGRAM_OPTIONS,
} from '../store';

interface StudentFormPageProps {
  googleFormUrl: string;
  registrations: StudentRegistration[];
  onSaveGoogleFormUrl: (url: string) => void;
  onAddRegistration: (reg: StudentRegistration) => void;
  onDeleteRegistration: (id: string) => void;
}

export function StudentFormPage({
  googleFormUrl,
  registrations,
  onSaveGoogleFormUrl,
  onAddRegistration,
  onDeleteRegistration,
}: StudentFormPageProps) {
  const [activeTab, setActiveTab] = useState<'student-form' | 'google-form' | 'submissions'>(
    'student-form'
  );

  // Google Form URL edit modal state
  const [urlModalOpen, setUrlModalOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState(googleFormUrl);
  const [urlError, setUrlError] = useState('');

  // Built-in Student Registration Form state
  const [studentName, setStudentName] = useState('');
  const [fatherOrGuardianName, setFatherOrGuardianName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [level, setLevel] = useState<ClassLevel>('Open');
  const [programs, setPrograms] = useState<string[]>(['Diniyiat Classes']);
  const [rollNo, setRollNo] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [school, setSchool] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  // Submissions search & delete
  const [searchQuery, setSearchQuery] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const safeExternalUrl = isSafeUrl(googleFormUrl) ? googleFormUrl : '';
  const embedUrl = useMemo(() => getEmbeddableGoogleFormUrl(googleFormUrl), [googleFormUrl]);

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return registrations;
    return registrations.filter(
      (r) =>
        r.studentName.toLowerCase().includes(q) ||
        r.fatherOrGuardianName.toLowerCase().includes(q) ||
        r.contactPhone.toLowerCase().includes(q) ||
        r.rollNo.toLowerCase().includes(q) ||
        r.level.toLowerCase().includes(q) ||
        r.programs.some((p) => p.toLowerCase().includes(q))
    );
  }, [registrations, searchQuery]);

  const toggleProgram = (prog: string) => {
    setPrograms((prev) =>
      prev.includes(prog) ? prev.filter((item) => item !== prog) : [...prev, prog]
    );
  };

  const resetForm = () => {
    setStudentName('');
    setFatherOrGuardianName('');
    setDateOfBirth('');
    setLevel('Open');
    setPrograms(['Diniyiat Classes']);
    setRollNo('');
    setContactPhone('');
    setEmail('');
    setAddress('');
    setSchool('');
    setEmergencyContact('');
    setNotes('');
    setFormError('');
  };

  const handleRegistrationSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = studentName.trim();
    const cleanGuardian = fatherOrGuardianName.trim();
    const cleanPhone = contactPhone.trim();

    if (!cleanName || !cleanGuardian || !cleanPhone) {
      setFormError('Student Name, Father / Guardian Name, and Contact Phone are required.');
      return;
    }

    setFormError('');
    onAddRegistration({
      id: createId(),
      studentName: cleanName,
      fatherOrGuardianName: cleanGuardian,
      dateOfBirth,
      level,
      programs,
      rollNo: rollNo.trim(),
      contactPhone: cleanPhone,
      email: email.trim(),
      address: address.trim(),
      school: school.trim(),
      emergencyContact: emergencyContact.trim(),
      notes: notes.trim(),
      submittedAt: new Date().toISOString(),
    });
    resetForm();
    setSubmittedSuccess(true);
  };

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlDraft.trim();
    if (!trimmed || !isSafeUrl(trimmed)) {
      setUrlError('Please enter a valid https:// Google Form URL.');
      return;
    }
    setUrlError('');
    onSaveGoogleFormUrl(trimmed);
    setUrlModalOpen(false);
  };

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10 sm:py-12 space-y-10">
      {/* Page Header */}
      <section className="border-b border-[#F5F1E8]/15 pb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium tracking-wider text-[#D5B16C]">
            Fatmiyah Girl Scout (Open) Group (Regd.)
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#F5F1E8]">
            Student Form
          </h1>
          <p className="text-sm sm:text-base text-[#D6DFD8] leading-relaxed">
            Submit student registration directly below or complete the official linked Google Form.
          </p>
        </div>

        {safeExternalUrl ? (
          <a
            href={safeExternalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <span>Open Official Google Form</span>
            <ExternalLink className="w-4 h-4" />
          </a>
        ) : null}
      </section>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Student form views"
          className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-[#041E14] border border-[#F5F1E8]/10"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'student-form'}
            onClick={() => {
              setActiveTab('student-form');
              setSubmittedSuccess(false);
            }}
            className={`px-4 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'student-form'
                ? 'bg-[#0C3F2B] text-[#D5B16C]'
                : 'text-[#D6DFD8] hover:text-[#F5F1E8]'
            }`}
          >
            Registration Form
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'google-form'}
            onClick={() => setActiveTab('google-form')}
            className={`px-4 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'google-form'
                ? 'bg-[#0C3F2B] text-[#D5B16C]'
                : 'text-[#D6DFD8] hover:text-[#F5F1E8]'
            }`}
          >
            Google Form Embed
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'submissions'}
            onClick={() => setActiveTab('submissions')}
            className={`px-4 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'submissions'
                ? 'bg-[#0C3F2B] text-[#D5B16C]'
                : 'text-[#D6DFD8] hover:text-[#F5F1E8]'
            }`}
          >
            Submissions ({registrations.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setUrlDraft(googleFormUrl);
            setUrlError('');
            setUrlModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#D6DFD8] hover:text-[#F5F1E8] border border-[#F5F1E8]/20 hover:bg-[#0C3F2B] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Edit3 className="w-3.5 h-3.5" />
          <span>Update Google Form Link</span>
        </button>
      </div>

      {/* BUILT-IN REGISTRATION FORM */}
      {activeTab === 'student-form' ? (
        <section className="max-w-3xl bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg p-6 sm:p-8 space-y-6">
          {submittedSuccess ? (
            <div className="py-10 text-center space-y-4">
              <CheckCircle2
                className="w-10 h-10 mx-auto text-[#D5B16C] stroke-[1.5]"
                aria-hidden="true"
              />
              <h2 className="font-display text-3xl font-semibold text-[#F5F1E8]">
                Registration Submitted
              </h2>
              <p className="text-sm text-[#D6DFD8] max-w-md mx-auto">
                The student registration has been recorded locally in this browser. You can view or
                export all responses under the Submissions tab.
              </p>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setSubmittedSuccess(false)}
                  className="px-5 py-2.5 text-xs font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors cursor-pointer"
                >
                  Submit Another Student
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('submissions')}
                  className="px-5 py-2.5 text-xs font-medium text-[#F5F1E8] border border-[#F5F1E8]/20 hover:bg-[#135138] rounded-md transition-colors cursor-pointer"
                >
                  View Submissions
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleRegistrationSubmit} className="space-y-6">
              <div className="space-y-1 pb-4 border-b border-[#F5F1E8]/15">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F1E8]">
                  Student Registration Form
                </h2>
                <p className="text-xs text-[#98B0A1]">
                  Fields marked with * are required. Prefer your official Google Form? Switch to
                  Google Form Embed or click Open Official Google Form above.
                </p>
              </div>

              {formError ? (
                <div className="px-4 py-3 rounded-md border border-[#A83232]/60 bg-[#3B1515]/50 text-xs text-[#F5C2C2]">
                  {formError}
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Student Full Name <span className="text-[#D46A6A]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Enter student full name"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Father / Guardian Name <span className="text-[#D46A6A]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={fatherOrGuardianName}
                    onChange={(e) => setFatherOrGuardianName(e.target.value)}
                    placeholder="Enter father or guardian name"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Date of Birth
                  </label>
                  <input
                    type="date"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] font-mono-tabular focus:border-[#D5B16C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Level / Group
                  </label>
                  <select
                    value={level}
                    onChange={(e) => setLevel(e.target.value as ClassLevel)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] focus:border-[#D5B16C]"
                  >
                    {CLASS_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl} className="bg-[#073121]">
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Roll No (if assigned)
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={rollNo}
                    onChange={(e) => setRollNo(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] font-mono-tabular placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                  />
                </div>
              </div>

              <fieldset className="space-y-2.5">
                <legend className="text-xs font-medium text-[#D6DFD8]">
                  Programs / Classes Enrolling In
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {STUDENT_PROGRAM_OPTIONS.map((prog) => {
                    const checked = programs.includes(prog);
                    return (
                      <label
                        key={prog}
                        className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-md border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[#135138] border-[#D5B16C]/70 text-[#F5F1E8]'
                            : 'bg-[#073121] border-[#F5F1E8]/15 text-[#D6DFD8] hover:border-[#F5F1E8]/35'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleProgram(prog)}
                          className="accent-[#D5B16C] w-3.5 h-3.5"
                        />
                        <span>{prog}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Contact Phone / WhatsApp <span className="text-[#D46A6A]">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={60}
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="Phone number"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] font-mono-tabular placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Email Address (optional)
                  </label>
                  <input
                    type="email"
                    maxLength={140}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@example.com"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    School / Institution (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={school}
                    onChange={(e) => setSchool(e.target.value)}
                    placeholder="Current school or college"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Emergency Contact (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={emergencyContact}
                    onChange={(e) => setEmergencyContact(e.target.value)}
                    placeholder="Name and phone number"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                  Home Address / Area
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                  Notes / Previous Diniyiat or Qirat Experience
                </label>
                <textarea
                  rows={3}
                  maxLength={800}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional notes for instructors"
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                />
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  className="px-6 py-2.5 text-sm font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors cursor-pointer"
                >
                  Submit Registration
                </button>
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-5 py-2.5 text-sm font-medium text-[#D6DFD8] hover:text-[#F5F1E8] border border-[#F5F1E8]/20 rounded-md transition-colors cursor-pointer"
                >
                  Clear Form
                </button>
              </div>
            </form>
          )}
        </section>
      ) : null}

      {/* GOOGLE FORM EMBED */}
      {activeTab === 'google-form' ? (
        <section className="space-y-4">
          <div className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-2xl font-semibold text-[#F5F1E8]">
                Linked Official Google Form
              </h2>
              <p className="text-xs text-[#D6DFD8] max-w-2xl">
                Because this Google Form requires signing in to a Google Account, your browser may
                ask you to open it directly in a new tab if the embedded view does not sign in.
              </p>
            </div>
            {safeExternalUrl ? (
              <a
                href={safeExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <span>Open in New Tab</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ) : null}
          </div>

          {embedUrl ? (
            <div className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg overflow-hidden">
              <iframe
                src={embedUrl}
                title="Fatmiyah Girl Scout Student Google Form"
                className="w-full h-[780px] bg-white"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          ) : (
            <div className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg px-6 py-14 text-center space-y-3">
              <p className="text-sm text-[#D6DFD8]">No valid Google Form URL is configured.</p>
            </div>
          )}
        </section>
      ) : null}

      {/* SUBMISSIONS TABLE */}
      {activeTab === 'submissions' ? (
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="relative w-full sm:w-80">
              <Search
                className="w-4 h-4 text-[#98B0A1] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student, guardian, or phone"
                aria-label="Search student submissions"
                className="w-full pl-10 pr-4 py-2 text-sm rounded-md bg-[#041E14] border border-[#F5F1E8]/15 text-[#F5F1E8] placeholder-[#98B0A1]/80 focus:border-[#D5B16C]"
              />
            </div>

            {registrations.length > 0 ? (
              <button
                type="button"
                onClick={() => exportRegistrationsCsv(registrations)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Export Submissions CSV</span>
              </button>
            ) : null}
          </div>

          {registrations.length === 0 ? (
            <div className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg px-6 py-16 text-center space-y-4">
              <ClipboardList
                className="w-9 h-9 mx-auto text-[#D5B16C]/70 stroke-[1.25]"
                aria-hidden="true"
              />
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F1E8]">
                No student submissions yet
              </h2>
              <p className="text-sm text-[#D6DFD8] max-w-md mx-auto">
                Registrations submitted through the Student Form tab will appear here for review and
                CSV export.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('student-form')}
                className="px-5 py-2.5 text-sm font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors cursor-pointer"
              >
                Open Registration Form
              </button>
            </div>
          ) : filteredSubmissions.length === 0 ? (
            <div className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg px-6 py-10 text-center text-sm text-[#D6DFD8]">
              No submissions match your search.
            </div>
          ) : (
            <div className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg divide-y divide-[#F5F1E8]/12">
              {filteredSubmissions.map((reg) => (
                <article key={reg.id} className="p-6 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-xs font-medium text-[#D5B16C]">
                        <span>{reg.level} Group</span>
                        {reg.rollNo ? (
                          <>
                            <span aria-hidden="true" className="mx-2 text-[#F5F1E8]/30">
                              ·
                            </span>
                            <span className="font-mono-tabular text-[#D6DFD8]">
                              Roll: {reg.rollNo}
                            </span>
                          </>
                        ) : null}
                        <span aria-hidden="true" className="mx-2 text-[#F5F1E8]/30">
                          ·
                        </span>
                        <span className="font-mono-tabular text-[#98B0A1]">
                          {formatDateDisplay(reg.submittedAt.slice(0, 10))}
                        </span>
                      </div>
                      <h3 className="font-display text-2xl font-semibold text-[#F5F1E8]">
                        {reg.studentName}
                      </h3>
                      <p className="text-sm text-[#D6DFD8]">
                        Guardian: {reg.fatherOrGuardianName}
                        <span aria-hidden="true" className="mx-2 text-[#F5F1E8]/30">
                          ·
                        </span>
                        <span className="font-mono-tabular">{reg.contactPhone}</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setDeletingId((cur) => (cur === reg.id ? null : reg.id))
                      }
                      aria-label={`Delete submission for ${reg.studentName}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F5C2C2] border border-[#A83232]/50 hover:bg-[#A83232]/20 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>

                  {reg.programs.length > 0 ? (
                    <p className="text-xs text-[#D5B16C]">
                      Programs: <span className="text-[#D6DFD8]">{reg.programs.join(' · ')}</span>
                    </p>
                  ) : null}

                  <div className="text-xs text-[#98B0A1] flex flex-wrap gap-x-4 gap-y-1">
                    {reg.dateOfBirth ? (
                      <span className="font-mono-tabular">
                        DOB: {formatDateDisplay(reg.dateOfBirth)}
                      </span>
                    ) : null}
                    {reg.school ? <span>School: {reg.school}</span> : null}
                    {reg.email ? <span>Email: {reg.email}</span> : null}
                    {reg.emergencyContact ? (
                      <span>Emergency: {reg.emergencyContact}</span>
                    ) : null}
                    {reg.address ? <span>Address: {reg.address}</span> : null}
                  </div>

                  {reg.notes ? (
                    <p className="text-sm text-[#D6DFD8]/90 leading-relaxed whitespace-pre-line">
                      {reg.notes}
                    </p>
                  ) : null}

                  {deletingId === reg.id ? (
                    <div className="pt-2 flex items-center gap-3 text-xs border-t border-[#F5F1E8]/10">
                      <span className="text-[#F5C2C2]">Remove this submission permanently?</span>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteRegistration(reg.id);
                          setDeletingId(null);
                        }}
                        className="px-3 py-1.5 rounded bg-[#A83232] text-[#F5F1E8] font-semibold cursor-pointer"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingId(null)}
                        className="px-3 py-1.5 rounded border border-[#F5F1E8]/20 text-[#D6DFD8] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* Update Google Form URL Modal */}
      {urlModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="form-url-modal-title"
        >
          <div
            className="absolute inset-0 bg-[#041E14]/80 backdrop-blur-[2px]"
            onClick={() => setUrlModalOpen(false)}
          />
          <form
            onSubmit={handleSaveUrl}
            className="relative z-10 w-full max-w-lg bg-[#0C3F2B] border border-[#F5F1E8]/20 rounded-lg overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#F5F1E8]/15 flex items-center justify-between">
              <h3
                id="form-url-modal-title"
                className="font-display text-2xl font-semibold text-[#F5F1E8]"
              >
                Update Google Form Link
              </h3>
              <button
                type="button"
                onClick={() => setUrlModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 text-[#D6DFD8] hover:text-[#F5F1E8] rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <label className="block text-xs font-medium text-[#D6DFD8]">Google Form URL</label>
              <input
                type="url"
                required
                maxLength={600}
                value={urlDraft}
                onChange={(e) => {
                  setUrlDraft(e.target.value);
                  setUrlError('');
                }}
                placeholder="https://docs.google.com/forms/..."
                className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] focus:border-[#D5B16C]"
              />
              {urlError ? <p className="text-xs text-[#F5C2C2]">{urlError}</p> : null}
              <p className="text-xs text-[#98B0A1] leading-relaxed">
                Note: For students to fill out the embedded form without signing in, disable
                &ldquo;Limit to 1 response&rdquo; in Google Forms settings.
              </p>
            </div>
            <div className="px-6 py-4 border-t border-[#F5F1E8]/15 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setUrlModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-[#D6DFD8] hover:text-[#F5F1E8] border border-[#F5F1E8]/20 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md cursor-pointer"
              >
                Save Link
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
