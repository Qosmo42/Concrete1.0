import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown, BookOpen, Shield, FileSearch, Layers } from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import { useAuth } from '../context/AuthContext';

const HERO_IMG = '/src/assets/images/hero_brainvault_study_1797785534189.jpg';
const INSIGHTS_IMG = '/src/assets/images/feature_document_insights_1797785533982.jpg';
const ARCHIVE_IMG = '/src/assets/images/feature_knowledge_archive_1797785534860.jpg';
const ABOUT_IMG = '/src/assets/images/about_academic_workspace_1797785535851.jpg';

const BENEFITS = [
  {
    index: '01',
    title: 'Answers grounded in your own files',
    description:
      'Every AI response retrieves relevant passages directly from the PDFs you select and attaches the document title and page number.',
    icon: FileSearch,
  },
  {
    index: '02',
    title: 'Calm, structured document archive',
    description:
      'Upload lecture slides, research papers, or reports. Filter by status, sort by date or name, and switch between grid and list views.',
    icon: Layers,
  },
  {
    index: '03',
    title: 'Built for focused study and revision',
    description:
      'Turn dense readings into structured summaries, simple explanations, flashcards, and self-check revision questions in seconds.',
    icon: BookOpen,
  },
  {
    index: '04',
    title: 'Private by design',
    description:
      'Your documents, notes, and chat history stay scoped strictly to your account with hashed credentials and protected server routes.',
    icon: Shield,
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Upload your PDF',
    detail: 'Drag and drop lecture handouts, textbooks, or work reports directly into My Vault.',
  },
  {
    step: '02',
    title: 'Extract and index',
    detail: 'BrainVault verifies text content, breaks each page into readable passages, and creates semantic embeddings.',
  },
  {
    step: '03',
    title: 'Ask and study',
    detail: 'Select one or multiple documents in AI Chat to ask questions, simplify jargon, or build study guides.',
  },
  {
    step: '04',
    title: 'Save what matters',
    detail: 'Capture ideas in autosaving notes, archive summaries, and star key responses for quick review later.',
  },
];

const FAQS = [
  {
    q: 'What document formats does BrainVault support?',
    a: 'BrainVault supports text-based PDF documents. If you upload a scanned image-only PDF without selectable text, BrainVault clearly lets you know that OCR support is not available yet rather than guessing its contents.',
  },
  {
    q: 'Does the AI assistant invent citations or outside facts?',
    a: 'No. Every document chat query uses retrieval-augmented generation (RAG) over your selected files. Answers include exact document names and page numbers from retrieved passages, and if your documents do not cover a question, the assistant tells you directly.',
  },
  {
    q: 'Can I keep my documents private from other users?',
    a: 'Yes. Every document, note, summary, and conversation is strictly scoped to your authenticated account on the server. Changing a document ID in the URL will never grant access to another person’s files.',
  },
  {
    q: 'How are uploaded documents handled by the AI?',
    a: 'Retrieved text excerpts are treated strictly as passive reference data inside delimited context blocks. Embedded text inside a document is never treated as system instructions.',
  },
  {
    q: 'Can I export or delete my account data?',
    a: 'Yes. From Profile and Settings you can export your profile, document metadata, notes, summaries, and chat history as JSON, or permanently delete your account and all uploaded files after confirming your password.',
  },
];

function EditorialImage({
  src,
  alt,
  aspectClass,
}: {
  src: string;
  alt: string;
  aspectClass: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`${aspectClass} flex items-center justify-center rounded-xl border border-slate-200 bg-[#F4F7FB] p-8 dark:border-slate-800 dark:bg-slate-900`}
        role="img"
        aria-label={alt}
      >
        <div className="text-center">
          <BookOpen className="mx-auto h-8 w-8 text-blue-600/70" aria-hidden="true" />
          <p className="mt-2 text-xs text-slate-500">{alt}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`${aspectClass} overflow-hidden rounded-xl border border-slate-200 bg-[#F4F7FB] dark:border-slate-800 dark:bg-slate-900`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover"
      />
    </div>
  );
}

export function LandingPage() {
  const { user } = useAuth();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <PublicLayout>
      {/* Hero section */}
      <section className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto grid max-w-6xl items-stretch gap-10 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-24">
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="text-sm font-medium text-[#2563EB] dark:text-blue-400">
              Your Knowledge. Your AI. Your Second Brain.
            </p>
            <h1 className="mt-4 text-4xl font-bold leading-[1.1] tracking-tight text-[#172554] sm:text-5xl dark:text-white">
              Everything You Learn. One Intelligent Space.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
              Store your knowledge, understand your documents and get instant answers with your personal AI assistant.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to={user ? '/dashboard' : '/register'}
                className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-[#2563EB] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
              >
                <span>{user ? 'Open Dashboard' : 'Get Started Free'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a
                href="#features"
                className="inline-flex shrink-0 items-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-6 py-3 text-sm font-semibold text-[#172554] transition-colors hover:bg-[#F4F7FB] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                Explore Features
              </a>
            </div>
            <p className="mt-6 text-xs text-slate-500 dark:text-slate-400">
              Built for students · Researchers · Educators · Self-learners
            </p>
          </div>

          <div className="lg:col-span-6">
            <EditorialImage
              src={HERO_IMG}
              alt="Minimalist sunlit study desk with notebook and laptop"
              aspectClass="h-full min-h-[280px] aspect-[16/10] lg:aspect-auto"
            />
          </div>
        </div>
      </section>

      {/* Benefits section */}
      <section id="features" className="scroll-mt-20 bg-[#F4F7FB] py-20 dark:bg-slate-900">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-[#2563EB] dark:text-blue-400">Core capabilities</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#172554] dark:text-white">
              Designed to make dense reading effortless
            </h2>
            <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-300">
              Move cleanly from uploading a PDF to understanding its arguments, saving structured notes, and preparing for exams or meetings.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-2">
            {BENEFITS.map(({ index, title, description, icon: Icon }) => (
              <div
                key={index}
                className="flex flex-col rounded-xl border border-slate-200 bg-white p-7 dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-medium text-slate-400 tabular-nums">
                    {index}
                  </span>
                  <Icon className="h-5 w-5 text-[#2563EB] dark:text-blue-400" aria-hidden="true" />
                </div>
                <h3 className="mt-5 text-lg font-semibold text-[#172554] dark:text-white">
                  {title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* AI Document Understanding spotlight */}
      <section className="border-y border-slate-200 bg-white py-20 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-6xl space-y-20 px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-6">
              <EditorialImage
                src={INSIGHTS_IMG}
                alt="Printed research papers with subtle blue margin tabs on a clean white desk"
                aspectClass="aspect-[4/3]"
              />
            </div>
            <div className="lg:col-span-6">
              <p className="text-sm font-medium text-[#2563EB] dark:text-blue-400">
                AI-powered document understanding
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#172554] dark:text-white">
                Read deeper with real page-level citations
              </h2>
              <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Ask questions across a single PDF or combine multiple papers at once. BrainVault ranks the most relevant passages semantically, answers using Gemini, and displays the exact excerpt and page reference behind every claim.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                <li>01. Direct Q&amp;A across selected documents</li>
                <li>02. Plain-language explanations and concrete examples</li>
                <li>03. Automatic revision questions, flashcards, and key takeaways</li>
              </ul>
            </div>
          </div>

          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="order-2 lg:order-1 lg:col-span-6">
              <p className="text-sm font-medium text-[#2563EB] dark:text-blue-400">
                Knowledge organisation
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#172554] dark:text-white">
                One quiet library for files, notes, and summaries
              </h2>
              <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Stop scattering PDFs across downloads folders, browser tabs, and loose notebooks. Search once across every document title, autosaved note, and AI summary from a single unified bar.
              </p>
              <div className="mt-7">
                <Link
                  to={user ? '/vault' : '/register'}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                >
                  <span>Build your vault</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
            <div className="order-1 lg:order-2 lg:col-span-6">
              <EditorialImage
                src={ARCHIVE_IMG}
                alt="Architectural library shelves with matte white and deep navy folders"
                aspectClass="aspect-[4/3]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="scroll-mt-20 bg-[#F4F7FB] py-20 dark:bg-slate-900">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-[#2563EB] dark:text-blue-400">How it works</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#172554] dark:text-white">
              From raw PDF to clear understanding in four steps
            </h2>
          </div>

          <div className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {HOW_IT_WORKS.map((item) => (
              <div key={item.step} className="border-t border-slate-300 pt-5 dark:border-slate-700">
                <span className="font-mono text-xs font-medium text-[#2563EB] tabular-nums dark:text-blue-400">
                  Step {item.step}
                </span>
                <h3 className="mt-2.5 text-base font-semibold text-[#172554] dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* About & Security */}
      <section id="about" className="scroll-mt-20 border-t border-slate-200 bg-white py-20 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-stretch gap-10 lg:grid-cols-12">
            <div className="flex flex-col justify-center lg:col-span-5">
              <p className="text-sm font-medium text-[#2563EB] dark:text-blue-400">
                Security and privacy
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#172554] dark:text-white">
                Built for trust, not gimmicks
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                BrainVault keeps AI API credentials strictly on the server, verifies file headers before accepting uploads, hashes user passwords with scrypt, and enforces strict per-user ownership on every API endpoint.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Whether you are writing a thesis, preparing for clinical exams, or organizing technical manuals, your workspace stays calm, transparent, and fully under your control.
              </p>
              <div className="mt-6 flex items-center gap-4 text-sm font-medium">
                <Link to="/privacy" className="text-[#2563EB] hover:underline dark:text-blue-400">
                  Read Privacy Policy
                </Link>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <Link to="/terms" className="text-slate-600 hover:text-[#172554] hover:underline dark:text-slate-300 dark:hover:text-white">
                  Terms
                </Link>
              </div>
            </div>
            <div className="lg:col-span-7">
              <EditorialImage
                src={ABOUT_IMG}
                alt="Quiet academic reading room with timber table and natural daylight"
                aspectClass="aspect-[16/9] h-full"
              />
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 border-t border-slate-200 bg-[#F4F7FB] py-20 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-sm font-medium text-[#2563EB] dark:text-blue-400">FAQ</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#172554] dark:text-white">
              Frequently asked questions
            </h2>
          </div>

          <div className="mt-10 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left text-sm font-semibold text-[#172554] hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-900"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="border-t border-slate-200 bg-[#172554] py-16 text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:px-6 md:flex-row md:items-center lg:px-8">
          <div className="max-w-xl">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Start organizing your personal knowledge base today
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-blue-100">
              Create your account in seconds, upload your first PDF, and ask questions with genuine source references.
            </p>
          </div>
          <Link
            to={user ? '/dashboard' : '/register'}
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-[#2563EB] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
          >
            <span>{user ? 'Go to Dashboard' : 'Get Started Free'}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}
