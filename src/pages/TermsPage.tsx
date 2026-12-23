import React from 'react';
import { PublicLayout } from '../components/PublicLayout';

export function TermsPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8">
        <h1 className="text-3xl font-bold tracking-tight text-[#172554] dark:text-white">
          Terms and Conditions
        </h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Last updated: December 2026
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <section>
            <h2 className="text-lg font-semibold text-[#172554] dark:text-white">
              1. Acceptable use
            </h2>
            <p className="mt-2">
              You agree to upload only documents that you own or have permission to store and study. You may not use BrainVault to store unlawful content, attempt to bypass authentication, probe other users’ data, or upload malicious files disguised as PDFs.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-[#172554] dark:text-white">
              2. AI-generated responses and citations
            </h2>
            <p className="mt-2">
              BrainVault uses retrieval-augmented generation to ground answers in your selected documents and display matching source excerpts. Always verify critical academic, legal, medical, or professional conclusions directly against the original source document.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-[#172554] dark:text-white">
              3. Account responsibility
            </h2>
            <p className="mt-2">
              You are responsible for maintaining the confidentiality of your password and for activities performed under your account. You can update your password or delete your account at any time in Profile &amp; Settings.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-[#172554] dark:text-white">
              4. Service availability and limits
            </h2>
            <p className="mt-2">
              Document uploads are subject to a configurable file-size limit, and AI endpoints enforce rate limits to protect service stability. Features relying on external AI APIs depend on the availability and quota of the configured Gemini API key.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-[#172554] dark:text-white">
              5. Changes to these terms
            </h2>
            <p className="mt-2">
              These terms may be updated as BrainVault evolves. Continued use of the application after updates indicates your acceptance of the revised terms.
            </p>
          </section>
        </div>
      </div>
    </PublicLayout>
  );
}
