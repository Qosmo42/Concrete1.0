import {
  ArrowRight,
  Box,
  ChevronDown,
  GitBranch,
  Github,
  Lock,
  Rocket,
  Terminal,
} from 'lucide-react';
import { useState } from 'react';
import { GitHubConnectButton } from '../components/GitHubConnectButton';
import type { PageRoute } from '../types';

interface LandingPageProps {
  onNavigate: (route: PageRoute) => void;
  onEnterDemo: () => void;
  onGitHubAuthSuccess: () => void;
  onOAuthSetupNotice: (callbackUrl: string, message: string) => void;
}

const PIPELINE_STAGES = [
  { num: '01', name: 'Source Code Checkout', detail: 'Clones repository commit SHA on an isolated GitHub Actions runner.' },
  { num: '02', name: 'Dependency Installation', detail: 'Detects npm, pnpm, yarn, bun, or pip lockfiles for deterministic installs.' },
  { num: '03', name: 'Code Validation', detail: 'Runs linting, formatting, and TypeScript checks before test execution.' },
  { num: '04', name: 'Automated Testing', detail: 'Executes configured unit and integration test suites; blocks failed builds.' },
  { num: '05', name: 'Application Build', detail: 'Produces optimized production bundles and records duration metrics.' },
  { num: '06', name: 'Docker Image Build', detail: 'Optional Dockerfile validation and Buildx image creation in CI.' },
  { num: '07', name: 'Deployment', detail: 'Promotes verified artifacts to Vercel or Render with rollback history.' },
];

const TECHNOLOGIES = [
  'React',
  'Next.js',
  'Node.js',
  'Vite',
  'HTML / CSS / JS',
  'Python',
  'Docker',
  'GitHub Actions',
  'Vercel',
  'Render',
];

const FAQS = [
  {
    q: 'Does DeployFlow actually run CI/CD pipelines or simulate them?',
    a: 'When you connect a real GitHub account, DeployFlow generates workflow YAML files, triggers real GitHub Actions runs via workflow_dispatch or signed webhooks, and retrieves execution details from GitHub. When exploring without credentials, Demo Mode uses clearly labeled sample records.',
  },
  {
    q: 'How are GitHub tokens and environment secrets protected?',
    a: 'OAuth tokens and secret environment variables are encrypted on the server using AES-256-GCM before storage, masked in every API response, and automatically redacted from build logs. Secrets are never exposed to frontend code.',
  },
  {
    q: 'Can untrusted repository code run directly on the DeployFlow server?',
    a: 'No. Builds, tests, and Docker image operations execute inside GitHub Actions or isolated CI runners. The web server validates Dockerfiles statically and never runs arbitrary shell or Docker daemon commands.',
  },
  {
    q: 'What happens if Vercel or Render credentials are not configured yet?',
    a: 'DeployFlow displays explicit setup instructions listing the required server-side secrets and clearly marks any demo deployments so you never confuse sample data with a real production release.',
  },
];

export function LandingPage({
  onNavigate,
  onEnterDemo,
  onGitHubAuthSuccess,
  onOAuthSetupNotice,
}: LandingPageProps) {
  const [selectedStage, setSelectedStage] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-8 px-6 h-16">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            DeployFlow
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600" aria-label="Primary navigation">
            <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#pipeline" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Pipeline
            </a>
            <a href="#faq" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Get Started
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 pt-14 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-blue-700 mb-4">
                Automated CI/CD Deployment Platform
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-950 leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)', textWrap: 'balance' }}
              >
                Automate Your Development. Build Faster. Deploy Smarter.
              </h1>
              <p className="mt-5 text-base lg:text-lg text-slate-600 leading-relaxed max-w-xl">
                Connect your GitHub repositories, automate builds and tests, and manage deployments through one powerful CI/CD platform.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('register')}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Get Started</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <GitHubConnectButton
                  purpose="login"
                  label="Connect GitHub"
                  variant="dark"
                  onSuccess={onGitHubAuthSuccess}
                  onSetupRequired={onOAuthSetupNotice}
                />
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-4 text-sm text-slate-500">
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="font-medium text-slate-900 underline underline-offset-4 hover:text-blue-700 transition-colors cursor-pointer"
                >
                  Explore Demo Workspace
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="hover:text-slate-900 transition-colors cursor-pointer"
                >
                  Sign in with email
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[280px] lg:min-h-[420px] overflow-hidden rounded-xl border border-slate-200 bg-[#0f172a]">
                <img
                  src="/src/assets/images/hero_deployflow_platform_1797764022863.jpg"
                  alt="Abstract modular infrastructure representing DeployFlow automated CI/CD pipeline stages"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* Supported Technologies strip below hero split */}
          <div className="mt-14 pt-8 border-t border-slate-200 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
              Supported stack
            </span>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium text-slate-700">
              {TECHNOLOGIES.map((tech, idx) => (
                <span key={tech} className="inline-flex items-center gap-5 whitespace-nowrap">
                  {idx > 0 && <span className="text-slate-300" aria-hidden="true">·</span>}
                  <span>{tech}</span>
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Asymmetric Platform Features */}
        <section id="features" className="bg-slate-50 border-y border-slate-200 py-20">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-950" style={{ textWrap: 'balance' }}>
                Built for real GitHub workflows and transparent delivery
              </h2>
              <p className="mt-3 text-base text-slate-600">
                Every pipeline connects directly to GitHub Actions, signed webhooks, encrypted secrets, and verified provider APIs.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="md:col-span-2 rounded-xl border border-slate-200 bg-white p-7">
                <Github className="h-5 w-5 text-blue-600 mb-4" aria-hidden="true" />
                <h3 className="font-display text-xl font-semibold text-slate-900">
                  GitHub OAuth, repository detection, and signed webhooks
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-xl">
                  Connect securely with minimum-scope OAuth, import public or private repositories, detect React, Next.js, Node.js, Vite, HTML, or Python automatically, and verify push events using HMAC-SHA256 signatures before triggering pipelines.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-7">
                <Terminal className="h-5 w-5 text-indigo-600 mb-4" aria-hidden="true" />
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Live WebSocket logs
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Stream stage progress, filter by severity, search output, copy or download full build logs with automatic secret redaction.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-7">
                <Box className="h-5 w-5 text-blue-600 mb-4" aria-hidden="true" />
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Static Dockerfile validation
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Inspect base image tags, non-root users, exposed ports, and multi-stage hints before building container images on isolated CI runners.
                </p>
              </div>

              <div className="md:col-span-2 rounded-xl border border-slate-200 bg-white p-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <Rocket className="h-5 w-5 text-blue-600 mb-4" aria-hidden="true" />
                  <h3 className="font-display text-lg font-semibold text-slate-900">
                    Gated deployments & rollbacks
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Deployments only proceed after build and test stages pass. Target production or preview on Vercel and Render with recorded history.
                  </p>
                </div>
                <div>
                  <Lock className="h-5 w-5 text-indigo-600 mb-4" aria-hidden="true" />
                  <h3 className="font-display text-lg font-semibold text-slate-900">
                    Encrypted environment secrets
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Store production, preview, and development variables encrypted at rest with AES-256-GCM and masked across API responses and logs.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="max-w-7xl mx-auto px-6 py-20">
          <div className="max-w-xl">
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-950">
              How DeployFlow works
            </h2>
            <p className="mt-3 text-base text-slate-600">
              Go from source repository to observable deployments in four straightforward steps.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 border-t border-slate-200 pt-10">
            {[
              { step: '01. Connect', title: 'Link GitHub OAuth', text: 'Authorize minimum repository scopes and browse branches and recent commits.' },
              { step: '02. Configure', title: 'Import & auto-detect', text: 'Detect framework, package manager, build commands, tests, and Dockerfile presence.' },
              { step: '03. Automate', title: 'Generate workflow YAML', text: 'Export a clean GitHub Actions workflow triggered manually or on verified pushes.' },
              { step: '04. Ship & monitor', title: 'Deploy with history', text: 'Track logs in real time, monitor test status, review analytics, and roll back cleanly.' },
            ].map((item) => (
              <div key={item.step} className="space-y-2.5">
                <p className="font-mono text-xs font-medium text-blue-700 tabular-nums">{item.step}</p>
                <h3 className="font-display text-lg font-semibold text-slate-900">{item.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{item.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 7-Stage Pipeline Preview */}
        <section id="pipeline" className="bg-[#0f172a] text-slate-100 py-20">
          <div className="max-w-7xl mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-6">
                <p className="text-sm font-medium text-blue-400 mb-3">
                  CI/CD Pipeline Preview
                </p>
                <h2 className="font-display text-3xl font-bold tracking-tight text-white" style={{ textWrap: 'balance' }}>
                  Seven structured stages from commit to production
                </h2>
                <p className="mt-3 text-slate-300 text-base leading-relaxed">
                  Select a stage to inspect how DeployFlow gates builds, automated tests, optional container builds, and deployments.
                </p>

                <div className="mt-7 divide-y divide-slate-800 border-y border-slate-800">
                  {PIPELINE_STAGES.map((stage, idx) => {
                    const active = selectedStage === idx;
                    return (
                      <button
                        key={stage.num}
                        type="button"
                        onClick={() => setSelectedStage(idx)}
                        className={`w-full text-left py-3 px-2 flex items-start justify-between gap-4 transition-colors cursor-pointer ${
                          active ? 'bg-slate-800/70' : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <span className="font-mono text-xs text-blue-400 mt-0.5 tabular-nums">{stage.num}</span>
                          <div>
                            <p className="text-sm font-medium text-white">{stage.name}</p>
                            {active && (
                              <p className="mt-1 text-xs text-slate-300 leading-relaxed">{stage.detail}</p>
                            )}
                          </div>
                        </div>
                        <GitBranch className={`h-4 w-4 shrink-0 mt-0.5 ${active ? 'text-blue-400' : 'text-slate-600'}`} aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="overflow-hidden rounded-xl border border-slate-700/80 bg-slate-900">
                  <img
                    src="/src/assets/images/pipeline_nodes_editorial_1797764021030.jpg"
                    alt="Seven connected modular blocks representing the DeployFlow automated CI/CD pipeline stages"
                    referrerPolicy="no-referrer"
                    className="w-full h-auto object-cover"
                  />
                </div>
                <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
                  <span>GitHub Actions execution engine</span>
                  <span className="font-mono tabular-nums">Stage {PIPELINE_STAGES[selectedStage].num} / 07</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="max-w-4xl mx-auto px-6 py-20">
          <h2 className="font-display text-3xl font-bold tracking-tight text-slate-950 text-center">
            Frequently asked questions
          </h2>
          <div className="mt-10 divide-y divide-slate-200 border-y border-slate-200">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="py-5">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <span className="text-base font-medium text-slate-900">{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 text-slate-500 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-3 text-sm text-slate-600 leading-relaxed max-w-2xl">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-14 text-center">
            <h3 className="font-display text-2xl font-semibold text-slate-950">
              Ready to automate your repository workflow?
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Start with your own GitHub account or inspect the preloaded Demo Workspace.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors cursor-pointer"
              >
                Create Free Account
              </button>
              <button
                type="button"
                onClick={onEnterDemo}
                className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Open Demo Mode
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500">
          <p className="font-display font-semibold text-slate-900">DeployFlow</p>
          <p>Automated CI/CD Deployment Platform · Portfolio Engineering Project</p>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => onNavigate('login')} className="hover:text-slate-900 cursor-pointer">
              Sign In
            </button>
            <button type="button" onClick={() => onNavigate('register')} className="hover:text-slate-900 cursor-pointer">
              Register
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
