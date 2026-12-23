import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, CheckCircle2, Mail, MapPin, Phone } from 'lucide-react';
import { CONTACT_INFO, CORE_PROJECTS } from '../data/inamigosData';
import { ResilientImage } from './ResilientImage';

type ActionMode = 'volunteer' | 'support';

interface PledgeRecord {
  mode: ActionMode;
  fullName: string;
  email: string;
  city: string;
  cause: string;
  commitment: string;
  submittedAt: string;
}

interface ActionSectionProps {
  preferredCause: string;
}

const STORAGE_KEY = 'inamigos_awareness_pledge_v1';

export function ActionSection({ preferredCause }: ActionSectionProps) {
  const [mode, setMode] = useState<ActionMode>('volunteer');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [cause, setCause] = useState(preferredCause || CORE_PROJECTS[0].name);
  const [commitment, setCommitment] = useState('Weekend Field Volunteer (4 hrs/week)');
  const [error, setError] = useState('');
  const [savedPledge, setSavedPledge] = useState<PledgeRecord | null>(null);

  useEffect(() => {
    if (preferredCause) {
      setCause(preferredCause);
    }
  }, [preferredCause]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        setSavedPledge(JSON.parse(raw) as PledgeRecord);
      }
    } catch {
      // ignore storage access issues
    }
  }, []);

  const handleModeSwitch = (nextMode: ActionMode) => {
    setMode(nextMode);
    setError('');
    setCommitment(
      nextMode === 'volunteer'
        ? 'Weekend Field Volunteer (4 hrs/week)'
        : 'Sponsor Monthly Ration or School Kits',
    );
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!fullName.trim() || !email.trim() || !city.trim()) {
      setError('Please enter your name, email address, and city so a local coordinator can reach you.');
      return;
    }

    const record: PledgeRecord = {
      mode,
      fullName: fullName.trim(),
      email: email.trim(),
      city: city.trim(),
      cause,
      commitment,
      submittedAt: new Date().toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
    };

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
    } catch {
      // ignore storage quota errors
    }

    setError('');
    setSavedPledge(record);
  };

  const handleReset = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setSavedPledge(null);
    setFullName('');
    setEmail('');
    setCity('');
    setError('');
  };

  return (
    <section id="get-involved" className="py-20 bg-[#F1EFE6] border-b border-[#DEDFD4]">
      <div className="max-w-6xl mx-auto px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          {/* Left Narrative + Real Community Photo */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-6">
            <div>
              <p className="text-xs font-medium uppercase tracking-widest text-[#165735]">
                There’s a Place for You Here
              </p>
              <h2 className="mt-2 font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#1C1917] [text-wrap:balance]">
                Bring what you can. Be part of what comes next.
              </h2>
              <p className="mt-4 text-base text-[#57534E] leading-relaxed">
                Whether you offer a weekend hour, a professional skill through Project Vikas, or
                supplies for a community drive, collective action begins when neighbours step forward.
              </p>
            </div>

            <figure className="bg-[#FFFFFF] border border-[#DEDFD4] rounded-xl overflow-hidden">
              <div className="aspect-square max-h-80 w-full overflow-hidden">
                <ResilientImage
                  src="/images/community.webp"
                  alt="InAmigos Foundation volunteer sharing supplies with a community member"
                  fallbackTitle="Community Engagement"
                  className="w-full h-full object-cover"
                />
              </div>
              <figcaption className="px-4 py-3 text-xs font-display italic text-[#57534E] border-t border-[#DEDFD4]">
                Fig. 9 — Direct community outreach and local neighbourhood engagement.
              </figcaption>
            </figure>

            <div className="space-y-2.5 text-sm text-[#1C1917] pt-2">
              <p className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#165735] mt-1 shrink-0" aria-hidden="true" />
                <span>{CONTACT_INFO.address}</span>
              </p>
              <p className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#165735] shrink-0" aria-hidden="true" />
                <a
                  href={`tel:${CONTACT_INFO.phone.replace(/\s+/g, '')}`}
                  className="hover:underline underline-offset-4"
                >
                  {CONTACT_INFO.phone}
                </a>
              </p>
              <p className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#165735] shrink-0" aria-hidden="true" />
                <a
                  href={`mailto:${CONTACT_INFO.email}`}
                  className="hover:underline underline-offset-4"
                >
                  {CONTACT_INFO.email}
                </a>
              </p>
            </div>
          </div>

          {/* Right Interactive Volunteer / Support Card */}
          <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#DEDFD4] rounded-xl p-7 sm:p-10 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#DEDFD4]">
                <div>
                  <h3 className="font-display text-2xl font-medium text-[#1C1917]">
                    {mode === 'volunteer' ? 'Join as a Volunteer or Intern' : 'Support a Foundation Cause'}
                  </h3>
                  <p className="mt-1 text-sm text-[#57534E]">
                    Register your interest or continue directly on the official InAmigos Foundation portal.
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="Choose how to participate"
                  className="inline-flex p-1 bg-[#EFECE3] border border-[#DEDFD4] rounded-lg"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'volunteer'}
                    onClick={() => handleModeSwitch('volunteer')}
                    className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      mode === 'volunteer'
                        ? 'bg-[#FFFFFF] text-[#1C1917] shadow-xs'
                        : 'text-[#57534E] hover:text-[#1C1917]'
                    }`}
                  >
                    Volunteer
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'support'}
                    onClick={() => handleModeSwitch('support')}
                    className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      mode === 'support'
                        ? 'bg-[#FFFFFF] text-[#1C1917] shadow-xs'
                        : 'text-[#57534E] hover:text-[#1C1917]'
                    }`}
                  >
                    Support Cause
                  </button>
                </div>
              </div>

              {savedPledge ? (
                <div className="mt-8 p-6 bg-[#F8F6EF] border border-[#DEDFD4] rounded-xl space-y-5">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-6 h-6 text-[#165735] shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <h4 className="font-display text-xl font-medium text-[#1C1917]">
                        Interest Recorded for {savedPledge.cause}
                      </h4>
                      <p className="mt-1 text-sm text-[#57534E]">
                        Thank you, {savedPledge.fullName}. Your local pledge summary is saved below.
                        To complete official onboarding or 80G tax-exempt donations, proceed to
                        InAmigos Foundation’s official website.
                      </p>
                    </div>
                  </div>

                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#DEDFD4] text-sm">
                    <div>
                      <dt className="text-xs uppercase tracking-wider text-[#57534E]">Participant</dt>
                      <dd className="mt-0.5 font-medium text-[#1C1917]">{savedPledge.fullName}</dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-wider text-[#57534E]">Location</dt>
                      <dd className="mt-0.5 font-medium text-[#1C1917]">{savedPledge.city}</dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-wider text-[#57534E]">Cause</dt>
                      <dd className="mt-0.5 font-medium text-[#165735]">{savedPledge.cause}</dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-wider text-[#57534E]">Commitment</dt>
                      <dd className="mt-0.5 font-medium text-[#1C1917]">{savedPledge.commitment}</dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <a
                      href={
                        savedPledge.mode === 'volunteer'
                          ? 'https://inamigosfoundation.org.in/volunteer'
                          : 'https://inamigosfoundation.org.in/donate'
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#ED5826] rounded-lg hover:bg-[#C94316] transition-colors"
                    >
                      <span>
                        {savedPledge.mode === 'volunteer'
                          ? 'Open Official Volunteer Portal'
                          : 'Open Official Donate Portal'}
                      </span>
                      <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      onClick={handleReset}
                      className="px-4 py-2.5 text-sm font-medium text-[#1C1917] border border-[#DEDFD4] rounded-lg hover:bg-[#EFECE3] transition-colors cursor-pointer"
                    >
                      Edit Details
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="pledge-name"
                        className="block text-xs font-medium uppercase tracking-wider text-[#57534E] mb-1.5"
                      >
                        Full Name
                      </label>
                      <input
                        id="pledge-name"
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g., Ananya Sharma"
                        className="w-full px-3.5 py-2.5 text-sm text-[#1C1917] bg-[#F8F6EF] border border-[#DEDFD4] rounded-lg focus:outline-2 focus:outline-[#165735]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="pledge-email"
                        className="block text-xs font-medium uppercase tracking-wider text-[#57534E] mb-1.5"
                      >
                        Email Address
                      </label>
                      <input
                        id="pledge-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full px-3.5 py-2.5 text-sm text-[#1C1917] bg-[#F8F6EF] border border-[#DEDFD4] rounded-lg focus:outline-2 focus:outline-[#165735]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="pledge-city"
                        className="block text-xs font-medium uppercase tracking-wider text-[#57534E] mb-1.5"
                      >
                        City & State
                      </label>
                      <input
                        id="pledge-city"
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="e.g., Bilaspur, Chhattisgarh"
                        className="w-full px-3.5 py-2.5 text-sm text-[#1C1917] bg-[#F8F6EF] border border-[#DEDFD4] rounded-lg focus:outline-2 focus:outline-[#165735]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="pledge-cause"
                        className="block text-xs font-medium uppercase tracking-wider text-[#57534E] mb-1.5"
                      >
                        Preferred Project
                      </label>
                      <select
                        id="pledge-cause"
                        value={cause}
                        onChange={(e) => setCause(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm text-[#1C1917] bg-[#F8F6EF] border border-[#DEDFD4] rounded-lg focus:outline-2 focus:outline-[#165735]"
                      >
                        {CORE_PROJECTS.map((project) => (
                          <option key={project.id} value={project.name}>
                            {project.name} ({project.focusArea})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="pledge-commitment"
                      className="block text-xs font-medium uppercase tracking-wider text-[#57534E] mb-1.5"
                    >
                      {mode === 'volunteer' ? 'How You Would Like to Help' : 'Contribution Focus'}
                    </label>
                    <select
                      id="pledge-commitment"
                      value={commitment}
                      onChange={(e) => setCommitment(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm text-[#1C1917] bg-[#F8F6EF] border border-[#DEDFD4] rounded-lg focus:outline-2 focus:outline-[#165735]"
                    >
                      {mode === 'volunteer' ? (
                        <>
                          <option value="Weekend Field Volunteer (4 hrs/week)">
                            Weekend Field Volunteer (4 hrs/week)
                          </option>
                          <option value="Student Internship (Project Vikas)">
                            Student Internship (Project Vikas)
                          </option>
                          <option value="Awareness & Content Creation (#InAmigos)">
                            Awareness & Content Creation (#InAmigos)
                          </option>
                          <option value="Corporate / Campus Chapter Partnership">
                            Corporate / Campus Chapter Partnership
                          </option>
                        </>
                      ) : (
                        <>
                          <option value="Sponsor Monthly Ration or School Kits">
                            Sponsor Monthly Ration or School Kits
                          </option>
                          <option value="Support Stray Animal Feeding (Project Jeev)">
                            Support Stray Animal Feeding (Project Jeev)
                          </option>
                          <option value="Fund Women Vocational Training (Project Udaan)">
                            Fund Women Vocational Training (Project Udaan)
                          </option>
                          <option value="CSR Partnership (CSR-1 & 80G Eligible)">
                            CSR Partnership (CSR-1 & 80G Eligible)
                          </option>
                        </>
                      )}
                    </select>
                  </div>

                  {error && (
                    <p
                      role="alert"
                      className="text-sm text-[#9A3412] bg-[#FDECE3] border border-[#ED5826]/30 rounded-lg px-4 py-2.5"
                    >
                      {error}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center px-6 py-3 text-sm font-medium text-white bg-[#ED5826] rounded-lg hover:bg-[#C94316] transition-colors cursor-pointer"
                    >
                      {mode === 'volunteer' ? 'Confirm Volunteer Pledge' : 'Confirm Support Pledge'}
                    </button>

                    <a
                      href={CONTACT_INFO.website}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-[#165735] hover:underline underline-offset-4"
                    >
                      <span>Visit inamigosfoundation.org.in</span>
                      <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                    </a>
                  </div>
                </form>
              )}
            </div>

            <p className="mt-6 pt-4 border-t border-[#DEDFD4] text-xs text-[#57534E]">
              Contributions are eligible under 80G & 12A tax exemptions · Official queries:{' '}
              <span className="font-mono">{CONTACT_INFO.altEmail}</span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
