import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, MapPin, CheckCircle2 } from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { Program, getRoleDashboardPath } from '../types';
import { useAuth } from '../context/AuthContext';
import { SafeImage } from '../components/ui/SafeImage';

interface PublicEvent {
  id: number;
  title: string;
  category: string;
  description: string;
  event_date: string;
  location: string;
  mode: string;
  image_url: string;
}

export function LandingPage() {
  const { user } = useAuth();
  const [programs, setPrograms] = useState<Program[]>([]);
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [inquiry, setInquiry] = useState({ full_name: '', email: '', phone: '', program_interest: '' });
  const [inquiryStatus, setInquiryStatus] = useState<{ ok?: boolean; msg?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api.get<Program[]>('/programs').then((r) => setPrograms(r.data)).catch(() => {});
    api.get<PublicEvent[]>('/engagement/events').then((r) => setEvents(r.data)).catch(() => {});
  }, []);

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInquiryStatus(null);
    if (!inquiry.full_name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inquiry.email.trim())) {
      setInquiryStatus({ ok: false, msg: 'Please enter your full name and a valid email address.' });
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/engagement/leads', {
        ...inquiry,
        lead_source: 'Website Inquiry',
      });
      setInquiryStatus({ ok: true, msg: 'Thank you. An admissions advisor will reach out with program guidance shortly.' });
      setInquiry({ full_name: '', email: '', phone: '', program_interest: '' });
    } catch (err) {
      setInquiryStatus({ ok: false, msg: extractErrorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-950/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto h-16 px-6 flex items-center justify-between gap-8">
          <Link to="/" className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            Nexgile EduSage
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#programs" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">Programs</a>
            <a href="#admissions" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">Admissions</a>
            <a href="#events" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">Events</a>
            <a href="#inquiry" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">Inquire</a>
          </nav>

          <div className="shrink-0">
            <Link
              to={user ? getRoleDashboardPath(user.role) : '/login'}
              className="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Portal' : 'Sign In'}
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Split */}
      <section className="max-w-7xl mx-auto px-6 py-12 lg:py-20">
        <div className="grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-semibold text-blue-700 dark:text-blue-400 tracking-wide mb-3">
              Fall 2026 &amp; Spring 2027 Admissions
            </p>
            <h1 className="text-[clamp(2.25rem,4vw,3.5rem)] leading-[1.1] font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
              Admissions and enrollment managed in one clear portal
            </h1>
            <p className="mt-5 text-base leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
              Nexgile-EduSage connects prospective students, admissions officers, faculty reviewers, and financial aid teams from first inquiry through confirmed enrollment deposit.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to={user ? '/apply' : '/register'}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
              >
                Start Application
                <ArrowRight className="w-4 h-4" />
              </Link>
              <a
                href="#programs"
                className="inline-flex items-center px-5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-900 rounded-lg transition-colors whitespace-nowrap"
              >
                Browse Programs
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-72 sm:h-96 lg:h-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
              <SafeImage
                src="/src/assets/images/hero_university_campus_1797828086306.jpg"
                alt="Nexgile-EduSage sunlit campus courtyard and academic atrium"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Full-width 4-column institutional strip */}
        <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 bg-slate-50 dark:bg-slate-900">
          {[
            { label: 'Active Degree Programs', value: `${programs.length || 6}` },
            { label: 'Role-Based Workspaces', value: '5' },
            { label: 'Upcoming Campus Events', value: `${events.length || 3}` },
            { label: 'Scholarship Tracks', value: '4' },
          ].map((stat) => (
            <div key={stat.label} className="px-6 py-5">
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">{stat.value}</div>
              <div className="text-xs text-slate-600 dark:text-slate-400 mt-1">{stat.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Academic Programs */}
      <section id="programs" className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40 py-16">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Academic programs</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Undergraduate and graduate cohorts accepting applications for 2026–2027.</p>
            </div>
            <Link to="/register" className="text-sm font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap">
              Create applicant account
            </Link>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {programs.map((p) => (
              <div key={p.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
                <div className="h-44 overflow-hidden bg-slate-100 dark:bg-slate-800">
                  <SafeImage src={p.image_url} alt={p.name} fallbackLabel={p.name} />
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {p.degree_level} · {p.department}
                  </div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-white mt-1.5">{p.name}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 line-clamp-2 flex-1">{p.description}</p>
                  <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-mono tabular-nums">${p.tuition_per_year.toLocaleString()}/yr</span>
                    <span>Deadline {p.application_deadline}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Admissions Process */}
      <section id="admissions" className="py-16 border-t border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-6">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mb-10">How admissions works</h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8">
            {[
              { step: '01. Apply Online', text: 'Create a single profile, apply to multiple academic programs, and save incomplete drafts locally until ready.' },
              { step: '02. Upload Credentials', text: 'Submit transcripts, certificates, ID proof, and fee waiver requests with automated checklist tracking.' },
              { step: '03. Faculty Evaluation', text: 'Assigned faculty score academic preparation, essays, leadership, and fit using a transparent 100-point rubric.' },
              { step: '04. Aid & Enrollment', text: 'Review admission offers, scholarship packages, pay deposits, and receive your official student ID code.' },
            ].map((item) => (
              <div key={item.step} className="pt-5 border-t border-slate-300 dark:border-slate-700">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">{item.step}</h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Events & Lead Inquiry */}
      <section id="events" className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40 py-16">
        <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-12">
          <div className="lg:col-span-7">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mb-6">Upcoming admissions events</h2>
            <div className="space-y-4">
              {events.map((ev) => (
                <div key={ev.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{ev.category} · {ev.mode}</div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-1">{ev.title}</h3>
                    <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" />{ev.event_date}</span>
                      <span className="inline-flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" />{ev.location}</span>
                    </div>
                  </div>
                  <Link
                    to="/register"
                    className="px-4 py-2 text-xs font-medium text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/40 whitespace-nowrap self-start sm:self-center"
                  >
                    Register
                  </Link>
                </div>
              ))}
            </div>
          </div>

          <div id="inquiry" className="lg:col-span-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">Request program information</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Leave your details to receive deadline reminders and scholarship eligibility information.
              </p>

              <form onSubmit={handleInquirySubmit} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={inquiry.full_name}
                    onChange={(e) => setInquiry({ ...inquiry, full_name: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-700"
                    placeholder="Alex Morgan"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={inquiry.email}
                    onChange={(e) => setInquiry({ ...inquiry, email: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-700"
                    placeholder="alex.morgan@example.edu"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Program of Interest</label>
                  <select
                    value={inquiry.program_interest}
                    onChange={(e) => setInquiry({ ...inquiry, program_interest: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  >
                    <option value="">Select a program</option>
                    {programs.map((p) => (
                      <option key={p.id} value={p.name}>{p.name}</option>
                    ))}
                  </select>
                </div>
                {inquiryStatus && (
                  <div className={`p-3 rounded-lg text-xs flex items-start gap-2 border ${
                    inquiryStatus.ok
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                      : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800'
                  }`}>
                    {inquiryStatus.ok && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
                    <span>{inquiryStatus.msg}</span>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {submitting ? 'Submitting...' : 'Submit Inquiry'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-8 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="font-semibold text-slate-900 dark:text-white">Nexgile EduSage</div>
          <div>© 2026 Nexgile-EduSage Admissions &amp; Enrollment Office</div>
          <div className="flex items-center gap-5">
            <Link to="/login" className="hover:text-slate-900 dark:hover:text-white">Portal Login</Link>
            <Link to="/register" className="hover:text-slate-900 dark:hover:text-white">Register</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
