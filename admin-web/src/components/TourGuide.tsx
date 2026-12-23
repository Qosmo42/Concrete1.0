import { useEffect, useState } from 'react';
import { X, ChevronLeft, ChevronRight, Compass } from 'lucide-react';
import type { AdminNavKey } from './Layout';

interface TourStep {
  target: string;
  title: string;
  description: string;
  example: string;
}

const MODULE_TOURS: Partial<Record<AdminNavKey, TourStep[]>> = {
  dashboard: [
    {
      target: 'main',
      title: 'Dashboard Overview',
      description: 'Monitor live KPIs, Question Distribution, Participation Trends, MCQ vs Theory split, and the Mini Calendar.',
      example: 'All numbers update automatically from your live Supabase PostgreSQL database.',
    },
  ],
  courses: [
    // List view
    {
      target: '[data-tour="courses-search"]',
      title: '1. Search Courses',
      description: 'Type a course code (e.g., CS101) or name to filter the table.',
      example: 'Type "CS101" to find your course instantly.',
    },
    {
      target: '[data-tour="courses-create"]',
      title: '2. Create a Course',
      description: 'Add a new course. Single characters or numbers (e.g., C, 1) are allowed.',
      example: 'Click "+ Create Course" → Enter Code & Name → Save.',
    },
    {
      target: '[data-tour="courses-manage"]',
      title: '3. Open Curriculum Builder',
      description: 'Click "Manage Content" to go inside this course and manage Chapters, Topics & Learning Content.',
      example: 'Open CS101 → click Tour again to spotlight the inside buttons!',
    },
    {
      target: '[data-tour="courses-toggle"]',
      title: '4. Active / Inactive',
      description: 'Toggle course availability for students without deleting data.',
      example: 'Inactive courses are hidden from the Student App.',
    },
    {
      target: '[data-tour="courses-edit"]',
      title: '5. Edit Course',
      description: 'Update course code, name, category, or description.',
      example: 'Click the pencil icon to modify any field.',
    },
    {
      target: '[data-tour="courses-delete"]',
      title: '6. Soft Delete Course',
      description: 'Safely archive a course without losing historical records.',
      example: 'Click the trash icon and confirm.',
    },
    // Inside course builder view
    {
      target: '[data-tour="course-back"]',
      title: '1. Back to All Courses',
      description: 'Return to the main Courses list anytime.',
      example: 'Click here after finishing chapters, topics, and materials.',
    },
    {
      target: '[data-tour="chapter-add"]',
      title: '2. Add Chapter (Auto-Numbered)',
      description: 'Creates a new chapter inside this course. Chapter Number auto-increments (max + 1).',
      example: 'Click "+ Add Chapter" → Enter Chapter Title → Save.',
    },
    {
      target: '[data-tour="topic-add"]',
      title: '3. Add Topic Inside Chapter',
      description: 'Creates a new topic nested inside the selected chapter.',
      example: 'Example: Inside Chapter 1 (INTRO), add "TYPES OF OS".',
    },
    {
      target: '[data-tour="content-add"]',
      title: '4. Upload Learning Content',
      description: 'Upload PDF, DOC, or DOCX study materials directly to this topic.',
      example: 'Supports multiple files, PDF preview, download, and version replacement.',
    },
  ],
  questions: [
    {
      target: '[data-tour="qb-marks-config"]',
      title: '1. Marks Config (Blueprint)',
      description: 'Save Course → Chapter → Topic → Type → Part → Marks/Q & Questions Needed rules in Supabase.',
      example: 'Multi-select Chapters & Topics, set Marks/Q (e.g., 1 or 2), and click + Save.',
    },
    {
      target: '[data-tour="qb-open-chapters"]',
      title: '2. Open Course Chapters',
      description: 'Click any course row or "Open Chapters" to drill into its chapters.',
      example: 'Open CS101 → click Tour again to spotlight Chapters & Topics!',
    },
    {
      target: '[data-tour="qb-open-topics"]',
      title: '2. Open Chapter Topics',
      description: 'Click any chapter row or "Open Topics" to manage its questions.',
      example: 'Open Ch 1 → click Tour again to spotlight Topic filter, Bulk Import & Add Question!',
    },
    {
      target: '[data-tour="qb-topic-dropdown"]',
      title: '1. Topics Multi-Select Filter',
      description: 'Select one topic, multiple topics, or All Topics with Select All & Clear.',
      example: '1 topic selected = no topicName needed in Excel; All Topics = topicName required.',
    },
    {
      target: '[data-tour="qb-export"]',
      title: '2. Export to Excel',
      description: 'Download all questions for this course as an Excel (.xlsx) sheet.',
      example: 'Use this for backup or offline review.',
    },
    {
      target: '[data-tour="qb-bulk-import"]',
      title: '3. Bulk Import (Excel / CSV)',
      description: 'Download MCQ/Theory templates, upload your file, validate strictly, and import only valid rows.',
      example: 'Invalid topics, difficulty levels, or disallowed marks are flagged per row.',
    },
    {
      target: '[data-tour="qb-add-question"]',
      title: '4. Add Question Manually',
      description: 'Add a single MCQ or Theory question with options, marks, difficulty, and explanation.',
      example: 'Click "+ Add Question" → fill statement & options → Save.',
    },
  ],
  assessments: [
    {
      target: '[data-tour="assess-create"]',
      title: '1. Create Assessment',
      description: 'Create an MCQ, Written, or Mixed assessment with schedule, duration, marks, max attempts, and Auto/Manual Evaluate mode.',
      example: 'Click "+ Create Assessment" → configure schedule & settings → Save.',
    },
    {
      target: 'main',
      title: '2. Open Exam Builder & Course Mapping',
      description: 'Click any assessment row or "Open Builder" to view Course-Wise Mapping & Individual Statistics (Progress %, Completed, Ongoing, Not Covered, and Reattempt count).',
      example: 'Click a course row or "Map Questions" to open the full-page question mapper.',
    },
    {
      target: 'main',
      title: '3. Map, Create & Edit Questions',
      description: 'Inside a course mapping page, select/deselect questions manually, use Automatic Distribution rules, click "+ Create New Question", or click "Edit" on any question to update it inline.',
      example: 'Changes persist immediately and update the exam question count & marks.',
    },
    {
      target: 'main',
      title: '4. Edit Assessment Anytime',
      description: 'Click the pencil icon on the main Assessments list to edit title, schedule, duration, passing marks, max attempts, or settings after creation.',
      example: 'Increasing Max Attempts automatically updates the Reattempt topic count.',
    },
    {
      target: '[data-tour="assess-delete"]',
      title: '5. Delete Assessment',
      description: 'Soft-delete an assessment and record the action in Audit Logs.',
      example: 'Click the trash icon and confirm.',
    },
  ],
  evaluation: [
    {
      target: 'main',
      title: 'Theory Evaluation',
      description: 'Review student written answers side-by-side with expected answers, enter marks & feedback, and publish results.',
      example: 'Filter by Pending → grade → Submit & Publish.',
    },
  ],
  analytics: [
    {
      target: 'main',
      title: 'Analytics & Reports',
      description: 'Drill down Course → Chapter → Topic → Question → Student and export reports to Excel or PDF.',
      example: 'Click any course row to drill into chapter and topic scores.',
    },
  ],
  masters: [
    {
      target: 'main',
      title: 'Masters (Roles, Users & Audit Logs)',
      description: 'Create custom roles with View/Create/Update/Delete/Approve menu access, manage users (manual/bulk), and inspect Audit Logs.',
      example: 'Deactivating a user blocks login immediately; deleting performs a safe soft delete.',
    },
  ],
  settings: [
    {
      target: 'main',
      title: 'Settings — Role-Based Menu Access',
      description: 'Configure which menus each role can access and perform View / Create / Update / Delete / Approve operations.',
      example: 'Select a role, toggle permissions, and click "Save Permissions". Use the top-right account menu to Logout.',
    },
  ],
};

interface TourGuideProps {
  open: boolean;
  activeNav: AdminNavKey;
  onClose: () => void;
}

export function TourGuide({ open, activeNav, onClose }: TourGuideProps) {
  const [visibleSteps, setVisibleSteps] = useState<TourStep[]>([]);
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  // Compute ONLY steps whose target element is currently visible on screen
  useEffect(() => {
    if (!open) return;
    const candidates = MODULE_TOURS[activeNav] || [];
    const timer = setTimeout(() => {
      const found = candidates.filter((s) => document.querySelector(s.target));
      setVisibleSteps(found);
      setStepIdx(0);
    }, 80);
    return () => clearTimeout(timer);
  }, [open, activeNav]);

  useEffect(() => {
    if (!open || visibleSteps.length === 0) {
      setRect(null);
      return;
    }

    const updateRect = () => {
      const step = visibleSteps[stepIdx];
      if (!step) return;
      const el = document.querySelector(step.target) as HTMLElement | null;
      if (el && step.target !== 'main') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setRect(el.getBoundingClientRect());
      } else {
        setRect(null);
      }
    };

    updateRect();
    window.addEventListener('resize', updateRect);
    window.addEventListener('scroll', updateRect, true);
    const t = setTimeout(updateRect, 200);
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('scroll', updateRect, true);
    };
  }, [open, visibleSteps, stepIdx]);

  if (!open || visibleSteps.length === 0) return null;

  const step = visibleSteps[stepIdx] || visibleSteps[0];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === visibleSteps.length - 1;

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
  const tooltipStyle: React.CSSProperties = isMobile
    ? {
        position: 'fixed',
        bottom: 16,
        left: 16,
        right: 16,
        zIndex: 60,
      }
    : rect
    ? {
        position: 'fixed',
        top: Math.min(window.innerHeight - 250, Math.max(16, rect.bottom + 12)),
        left: Math.min(window.innerWidth - 360, Math.max(16, rect.left)),
        zIndex: 60,
      }
    : {
        position: 'fixed',
        bottom: 24,
        right: 24,
        zIndex: 60,
      };

  return (
    <>
      {rect && <div className="fixed inset-0 bg-slate-900/30 z-40 pointer-events-none" />}

      {rect && (
        <div
          className="fixed z-50 pointer-events-none rounded-xl ring-4 ring-[#0ea5e9] shadow-[0_0_0_6px_rgba(14,165,233,0.22)] transition-all duration-300"
          style={{
            top: rect.top - 5,
            left: rect.left - 5,
            width: rect.width + 10,
            height: rect.height + 10,
          }}
        />
      )}

      <div style={tooltipStyle} className="sm:w-[340px] bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
        <div className="bg-gradient-to-r from-[#183b6d] to-[#0ea5e9] px-4 py-3 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 shrink-0" />
            <div>
              <div className="text-[10px] font-semibold text-sky-100 uppercase tracking-wide">
                Visual Tour • {stepIdx + 1} / {visibleSteps.length}
              </div>
              <div className="text-sm font-bold leading-tight">{step.title}</div>
            </div>
          </div>
          <button
            onClick={() => {
              localStorage.setItem('lms_tour_seen', '1');
              onClose();
            }}
            className="p-1 rounded-lg hover:bg-white/20"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2.5">
          <p className="text-xs text-slate-700 leading-relaxed">{step.description}</p>
          <div className="p-2.5 rounded-xl bg-[#f5f8fc] border border-[#d0e2f8] text-[11px] font-medium text-[#183b6d]">
            {step.example}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <button
              disabled={isFirst}
              onClick={() => setStepIdx((i) => i - 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold text-slate-600 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>

            {isLast ? (
              <button
                onClick={() => {
                  localStorage.setItem('lms_tour_seen', '1');
                  onClose();
                }}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
              >
                Finish
              </button>
            ) : (
              <button
                onClick={() => setStepIdx((i) => i + 1)}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#183b6d] text-white text-xs font-semibold"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
