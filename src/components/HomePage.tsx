import { useState } from 'react';
import { ArrowRight, BookOpen, Edit3, Mic, Plus, Trash2, Award, X } from 'lucide-react';
import type { GroupInfo, NoticeItem, PageId } from '../types';
import { createId, formatDateDisplay } from '../store';
import { MediaImage } from './MediaImage';

const HERO_IMAGE = '/src/assets/images/hero_scout_emblem_1797778466660.jpg';
const DINIYIAT_IMAGE = '/src/assets/images/diniyiat_books_1797778467310.jpg';
const QIRAT_IMAGE = '/src/assets/images/qirat_architecture_1797778467194.jpg';

interface HomePageProps {
  classCount: number;
  recitationCount: number;
  publishedResultCount: number;
  notices: NoticeItem[];
  groupInfo: GroupInfo;
  onNavigate: (page: PageId) => void;
  onSaveNotice: (notice: NoticeItem) => void;
  onDeleteNotice: (id: string) => void;
  onSaveGroupInfo: (info: GroupInfo) => void;
}

export function HomePage({
  classCount,
  recitationCount,
  publishedResultCount,
  notices,
  groupInfo,
  onNavigate,
  onSaveNotice,
  onDeleteNotice,
  onSaveGroupInfo,
}: HomePageProps) {
  const [noticeModalOpen, setNoticeModalOpen] = useState(false);
  const [editingNotice, setEditingNotice] = useState<NoticeItem | null>(null);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeDate, setNoticeDate] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [deletingNoticeId, setDeletingNoticeId] = useState<string | null>(null);

  const [infoModalOpen, setInfoModalOpen] = useState(false);
  const [infoDraft, setInfoDraft] = useState<GroupInfo>(groupInfo);

  const openNewNotice = () => {
    setEditingNotice(null);
    setNoticeTitle('');
    setNoticeDate(new Date().toISOString().slice(0, 10));
    setNoticeBody('');
    setNoticeModalOpen(true);
  };

  const openEditNotice = (n: NoticeItem) => {
    setEditingNotice(n);
    setNoticeTitle(n.title);
    setNoticeDate(n.date);
    setNoticeBody(n.body);
    setNoticeModalOpen(true);
  };

  const handleNoticeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = noticeTitle.trim();
    if (!trimmedTitle) return;
    onSaveNotice({
      id: editingNotice ? editingNotice.id : createId(),
      title: trimmedTitle,
      date: noticeDate,
      body: noticeBody.trim(),
      createdAt: editingNotice ? editingNotice.createdAt : new Date().toISOString(),
    });
    setNoticeModalOpen(false);
  };

  const openInfoEditor = () => {
    setInfoDraft({ ...groupInfo });
    setInfoModalOpen(true);
  };

  const handleInfoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveGroupInfo({
      registrationNumber: infoDraft.registrationNumber.trim(),
      meetingLocation: infoDraft.meetingLocation.trim(),
      coordinatorName: infoDraft.coordinatorName.trim(),
      contactPhone: infoDraft.contactPhone.trim(),
      contactEmail: infoDraft.contactEmail.trim(),
      meetingSchedule: infoDraft.meetingSchedule.trim(),
    });
    setInfoModalOpen(false);
  };

  const hasAnyGroupInfo = Object.values(groupInfo).some((v) => v.trim().length > 0);

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10 sm:py-14 space-y-16 sm:space-y-20">
      {/* Split Institutional Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
          <div className="text-xs font-medium tracking-wider text-[#D5B16C]">
            <span>Open Group</span>
            <span aria-hidden="true" className="mx-2 text-[#F5F1E8]/30">
              ·
            </span>
            <span>Registered</span>
          </div>

          <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-semibold leading-[1.08] tracking-tight text-[#F5F1E8] text-balance">
            Fatmiyah Girl Scout (Open) Group (Regd.)
          </h1>

          <p className="text-base sm:text-lg text-[#D6DFD8] leading-relaxed max-w-2xl">
            Official portal for managing Diniyiat Classes, archiving Qirat &amp; Manqabat
            recitations, and publishing verified student results.
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('result')}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>View Results</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('form')}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-[#F5F1E8] bg-[#0C3F2B] hover:bg-[#135138] border border-[#F5F1E8]/20 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Student Form</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('diniyiat')}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-[#D6DFD8] hover:text-[#D5B16C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Diniyiat Classes</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="h-72 sm:h-96 lg:h-full min-h-[300px] overflow-hidden rounded-lg border border-[#F5F1E8]/15 bg-[#0C3F2B]">
            <MediaImage
              src={HERO_IMAGE}
              alt="Bottle green ceremonial silk banner with embroidered geometric star and brass compass"
              fallbackTitle="Fatmiyah Girl Scout"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Full-width live summary strip */}
      <section aria-label="Record counts" className="border-y border-[#F5F1E8]/15 py-7">
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#F5F1E8]/15">
          <button
            type="button"
            onClick={() => onNavigate('diniyiat')}
            className="py-4 sm:py-0 sm:pr-8 text-left group cursor-pointer"
          >
            <div className="font-mono-tabular text-3xl sm:text-4xl font-medium text-[#D5B16C] group-hover:text-[#E2C280] transition-colors">
              {classCount}
            </div>
            <div className="mt-1 text-sm text-[#D6DFD8]">Diniyiat Classes scheduled</div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('qirat')}
            className="py-4 sm:py-0 sm:px-8 text-left group cursor-pointer"
          >
            <div className="font-mono-tabular text-3xl sm:text-4xl font-medium text-[#D5B16C] group-hover:text-[#E2C280] transition-colors">
              {recitationCount}
            </div>
            <div className="mt-1 text-sm text-[#D6DFD8]">Qirat &amp; Manqabat entries</div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('result')}
            className="py-4 sm:py-0 sm:pl-8 text-left group cursor-pointer"
          >
            <div className="font-mono-tabular text-3xl sm:text-4xl font-medium text-[#D5B16C] group-hover:text-[#E2C280] transition-colors">
              {publishedResultCount}
            </div>
            <div className="mt-1 text-sm text-[#D6DFD8]">Published student results</div>
          </button>
        </div>
      </section>

      {/* Program Sections */}
      <section className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F1E8]">
            Programs &amp; Portal Sections
          </h2>
          <span className="text-sm text-[#98B0A1]">Select a section to view or add records</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Card 1: Diniyiat Classes */}
          <button
            type="button"
            onClick={() => onNavigate('diniyiat')}
            className="group text-left bg-[#0C3F2B] border border-[#F5F1E8]/15 hover:border-[#D5B16C]/50 rounded-lg overflow-hidden flex flex-col transition-colors cursor-pointer"
          >
            <div className="h-44 overflow-hidden bg-[#041E14]">
              <MediaImage
                src={DINIYIAT_IMAGE}
                alt="Cloth-bound Islamic study books and open notebook on dark wood desk"
                fallbackTitle="Diniyiat Classes"
                className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
              />
            </div>
            <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <h3 className="font-display text-2xl font-semibold text-[#F5F1E8] group-hover:text-[#D5B16C] transition-colors">
                  01. Diniyiat Classes
                </h3>
                <p className="text-sm text-[#D6DFD8] leading-relaxed">
                  Maintain class schedules, instructors, venues, and level groups for ongoing
                  Diniyiat study.
                </p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-[#F5F1E8]/10 text-xs font-medium text-[#D5B16C]">
                <span className="font-mono-tabular">{classCount} recorded</span>
                <span className="inline-flex items-center gap-1">
                  Open <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          </button>

          {/* Card 2: Qirat & Manqabat */}
          <button
            type="button"
            onClick={() => onNavigate('qirat')}
            className="group text-left bg-[#0C3F2B] border border-[#F5F1E8]/15 hover:border-[#D5B16C]/50 rounded-lg overflow-hidden flex flex-col transition-colors cursor-pointer"
          >
            <div className="h-44 overflow-hidden bg-[#041E14]">
              <MediaImage
                src={QIRAT_IMAGE}
                alt="Bottle green glazed Islamic tilework alcove illuminated by an antique brass lantern"
                fallbackTitle="Qirat & Manqabat"
                className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
              />
            </div>
            <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <h3 className="font-display text-2xl font-semibold text-[#F5F1E8] group-hover:text-[#D5B16C] transition-colors">
                  02. Qirat &amp; Manqabat
                </h3>
                <p className="text-sm text-[#D6DFD8] leading-relaxed">
                  Catalog recitation entries across Qirat, Manqabat, Naat, and Hamd with event dates
                  and recording links.
                </p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-[#F5F1E8]/10 text-xs font-medium text-[#D5B16C]">
                <span className="font-mono-tabular">{recitationCount} recorded</span>
                <span className="inline-flex items-center gap-1">
                  Open <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          </button>

          {/* Card 3: Result (Intentional typographic panel) */}
          <button
            type="button"
            onClick={() => onNavigate('result')}
            className="group text-left bg-[#0C3F2B] border border-[#F5F1E8]/15 hover:border-[#D5B16C]/50 rounded-lg overflow-hidden flex flex-col transition-colors cursor-pointer"
          >
            <div className="h-44 bg-gradient-to-br from-[#041E14] via-[#073121] to-[#135138] border-b border-[#F5F1E8]/10 p-6 flex flex-col justify-between">
              <div className="flex items-center justify-between text-[#D5B16C]">
                <Award className="w-6 h-6 stroke-[1.5]" aria-hidden="true" />
                <span className="text-xs font-mono-tabular text-[#D6DFD8]">Result Sheet</span>
              </div>
              <div className="space-y-1">
                <div className="font-display text-2xl text-[#F5F1E8]">Official Evaluation</div>
                <div className="text-xs text-[#98B0A1]">
                  Roll No lookup · Subject marks · Printable card
                </div>
              </div>
            </div>
            <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <h3 className="font-display text-2xl font-semibold text-[#F5F1E8] group-hover:text-[#D5B16C] transition-colors">
                  03. Result
                </h3>
                <p className="text-sm text-[#D6DFD8] leading-relaxed">
                  Look up published student results by roll number or name, enter subject marks, and
                  print result cards.
                </p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-[#F5F1E8]/10 text-xs font-medium text-[#D5B16C]">
                <span className="font-mono-tabular">{publishedResultCount} published</span>
                <span className="inline-flex items-center gap-1">
                  Open <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Notices & Group Information */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
        {/* Notice Board */}
        <div className="lg:col-span-7 bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg p-6 sm:p-8 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-5 border-b border-[#F5F1E8]/15">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F1E8]">
              Notices &amp; Announcements
            </h2>
            <button
              type="button"
              onClick={openNewNotice}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Post Notice</span>
            </button>
          </div>

          {notices.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-[#D6DFD8]">No notices have been posted yet.</p>
              <p className="text-xs text-[#98B0A1]">
                Use Post Notice to share real schedules, exam dates, or group announcements.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#F5F1E8]/10">
              {notices.map((notice) => (
                <li key={notice.id} className="py-5 space-y-2">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <h3 className="text-base font-semibold text-[#F5F1E8]">{notice.title}</h3>
                      {notice.date ? (
                        <p className="text-xs text-[#98B0A1] font-mono-tabular">
                          {formatDateDisplay(notice.date)}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditNotice(notice)}
                        aria-label={`Edit ${notice.title}`}
                        className="p-2 text-[#D6DFD8] hover:text-[#D5B16C] rounded-md hover:bg-[#135138] transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeletingNoticeId((cur) => (cur === notice.id ? null : notice.id))
                        }
                        aria-label={`Delete ${notice.title}`}
                        className="p-2 text-[#D6DFD8] hover:text-[#D46A6A] rounded-md hover:bg-[#135138] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {notice.body ? (
                    <p className="text-sm text-[#D6DFD8] leading-relaxed whitespace-pre-line">
                      {notice.body}
                    </p>
                  ) : null}
                  {deletingNoticeId === notice.id ? (
                    <div className="pt-2 flex items-center gap-3 text-xs">
                      <span className="text-[#F5C2C2]">Remove this notice?</span>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteNotice(notice.id);
                          setDeletingNoticeId(null);
                        }}
                        className="px-3 py-1 rounded bg-[#A83232] text-[#F5F1E8] hover:bg-[#8E2929] font-medium cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingNoticeId(null)}
                        className="px-3 py-1 rounded border border-[#F5F1E8]/20 text-[#D6DFD8] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Group Details */}
        <div className="lg:col-span-5 bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 pb-5 border-b border-[#F5F1E8]/15">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F1E8]">
                Group Details
              </h2>
              <button
                type="button"
                onClick={openInfoEditor}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F5F1E8] border border-[#F5F1E8]/25 hover:border-[#D5B16C] hover:text-[#D5B16C] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{hasAnyGroupInfo ? 'Edit' : 'Add Details'}</span>
              </button>
            </div>

            {!hasAnyGroupInfo ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm text-[#D6DFD8]">
                  Group registration and contact details have not been added yet.
                </p>
                <p className="text-xs text-[#98B0A1]">
                  Add your official registration number, meeting location, schedule, and contact
                  details.
                </p>
              </div>
            ) : (
              <dl className="divide-y divide-[#F5F1E8]/10 text-sm">
                {groupInfo.registrationNumber ? (
                  <div className="py-3.5 flex flex-col gap-0.5">
                    <dt className="text-xs text-[#98B0A1]">Registration Number</dt>
                    <dd className="text-[#F5F1E8] font-mono-tabular">
                      {groupInfo.registrationNumber}
                    </dd>
                  </div>
                ) : null}
                {groupInfo.coordinatorName ? (
                  <div className="py-3.5 flex flex-col gap-0.5">
                    <dt className="text-xs text-[#98B0A1]">Group Leader / Coordinator</dt>
                    <dd className="text-[#F5F1E8]">{groupInfo.coordinatorName}</dd>
                  </div>
                ) : null}
                {groupInfo.meetingSchedule ? (
                  <div className="py-3.5 flex flex-col gap-0.5">
                    <dt className="text-xs text-[#98B0A1]">Meeting Schedule</dt>
                    <dd className="text-[#F5F1E8]">{groupInfo.meetingSchedule}</dd>
                  </div>
                ) : null}
                {groupInfo.meetingLocation ? (
                  <div className="py-3.5 flex flex-col gap-0.5">
                    <dt className="text-xs text-[#98B0A1]">Location / Venue</dt>
                    <dd className="text-[#F5F1E8]">{groupInfo.meetingLocation}</dd>
                  </div>
                ) : null}
                {groupInfo.contactPhone ? (
                  <div className="py-3.5 flex flex-col gap-0.5">
                    <dt className="text-xs text-[#98B0A1]">Contact Phone</dt>
                    <dd className="text-[#F5F1E8] font-mono-tabular">{groupInfo.contactPhone}</dd>
                  </div>
                ) : null}
                {groupInfo.contactEmail ? (
                  <div className="py-3.5 flex flex-col gap-0.5">
                    <dt className="text-xs text-[#98B0A1]">Contact Email</dt>
                    <dd className="text-[#F5F1E8]">{groupInfo.contactEmail}</dd>
                  </div>
                ) : null}
              </dl>
            )}
          </div>

          <div className="pt-6 mt-6 border-t border-[#F5F1E8]/10 flex items-center gap-6 text-xs text-[#98B0A1]">
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-[#D5B16C]" /> Diniyiat
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Mic className="w-3.5 h-3.5 text-[#D5B16C]" /> Qirat &amp; Manqabat
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-[#D5B16C]" /> Results
            </span>
          </div>
        </div>
      </section>

      {/* Notice Modal */}
      {noticeModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="notice-modal-title"
        >
          <div
            className="absolute inset-0 bg-[#041E14]/80 backdrop-blur-[2px]"
            onClick={() => setNoticeModalOpen(false)}
          />
          <form
            onSubmit={handleNoticeSubmit}
            className="relative z-10 w-full max-w-lg bg-[#0C3F2B] border border-[#F5F1E8]/20 rounded-lg overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#F5F1E8]/15 flex items-center justify-between">
              <h3
                id="notice-modal-title"
                className="font-display text-2xl font-semibold text-[#F5F1E8]"
              >
                {editingNotice ? 'Edit Notice' : 'Post Notice'}
              </h3>
              <button
                type="button"
                onClick={() => setNoticeModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 text-[#D6DFD8] hover:text-[#F5F1E8] rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                  Title <span className="text-[#D46A6A]">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                  placeholder="Enter notice title"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">Date</label>
                <input
                  type="date"
                  value={noticeDate}
                  onChange={(e) => setNoticeDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] font-mono-tabular focus:border-[#D5B16C]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                  Announcement Details
                </label>
                <textarea
                  rows={4}
                  maxLength={1000}
                  value={noticeBody}
                  onChange={(e) => setNoticeBody(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                  placeholder="Write announcement details"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#F5F1E8]/15 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setNoticeModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-[#D6DFD8] hover:text-[#F5F1E8] border border-[#F5F1E8]/20 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md cursor-pointer"
              >
                Save Notice
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Group Info Modal */}
      {infoModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="group-info-modal-title"
        >
          <div
            className="absolute inset-0 bg-[#041E14]/80 backdrop-blur-[2px]"
            onClick={() => setInfoModalOpen(false)}
          />
          <form
            onSubmit={handleInfoSubmit}
            className="relative z-10 w-full max-w-lg bg-[#0C3F2B] border border-[#F5F1E8]/20 rounded-lg overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#F5F1E8]/15 flex items-center justify-between">
              <h3
                id="group-info-modal-title"
                className="font-display text-2xl font-semibold text-[#F5F1E8]"
              >
                Edit Group Details
              </h3>
              <button
                type="button"
                onClick={() => setInfoModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 text-[#D6DFD8] hover:text-[#F5F1E8] rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                  Registration Number
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={infoDraft.registrationNumber}
                  onChange={(e) =>
                    setInfoDraft((d) => ({ ...d, registrationNumber: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] font-mono-tabular focus:border-[#D5B16C]"
                  placeholder="Enter official registration number"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                  Group Leader / Coordinator
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={infoDraft.coordinatorName}
                  onChange={(e) => setInfoDraft((d) => ({ ...d, coordinatorName: e.target.value }))}
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] focus:border-[#D5B16C]"
                  placeholder="Enter coordinator name"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                  Meeting Schedule
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={infoDraft.meetingSchedule}
                  onChange={(e) => setInfoDraft((d) => ({ ...d, meetingSchedule: e.target.value }))}
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] focus:border-[#D5B16C]"
                  placeholder="Days and timing"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                  Location / Venue
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={infoDraft.meetingLocation}
                  onChange={(e) => setInfoDraft((d) => ({ ...d, meetingLocation: e.target.value }))}
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] focus:border-[#D5B16C]"
                  placeholder="Enter center or address"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Contact Phone
                  </label>
                  <input
                    type="tel"
                    maxLength={60}
                    value={infoDraft.contactPhone}
                    onChange={(e) => setInfoDraft((d) => ({ ...d, contactPhone: e.target.value }))}
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] font-mono-tabular focus:border-[#D5B16C]"
                    placeholder="Phone number"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Contact Email
                  </label>
                  <input
                    type="email"
                    maxLength={140}
                    value={infoDraft.contactEmail}
                    onChange={(e) => setInfoDraft((d) => ({ ...d, contactEmail: e.target.value }))}
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] focus:border-[#D5B16C]"
                    placeholder="Email address"
                  />
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#F5F1E8]/15 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setInfoModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-[#D6DFD8] hover:text-[#F5F1E8] border border-[#F5F1E8]/20 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md cursor-pointer"
              >
                Save Details
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
