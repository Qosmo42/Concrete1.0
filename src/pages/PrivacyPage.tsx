import React from 'react';
import { PublicLayout } from '../components/PublicLayout';

export function PrivacyPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8">
        <h1 className="text-3xl font-bold tracking-tight text-[#172554] dark:text-white">
          Privacy Policy
        </h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Last updated: December 2026
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <section>
            <h2 className="text-lg font-semibold text-[#172554] dark:text-white">
              1. Information you provide
            </h2>
            <p className="mt-2">
              BrainVault stores your display name, email address (managed by Supabase Authentication), uploaded PDF documents, extracted text chunks, vector embeddings, notes, generated summaries, and AI chat history. Passwords are never stored in your profile record.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-[#172554] dark:text-white">
              2. How AI processing works
            </h2>
            <p className="mt-2">
              PDF indexing, question answering, and summary generation run inside authenticated Supabase Edge Functions. Only relevant excerpts from your selected documents are sent to the Google Gemini API, and privileged API keys never reach your browser.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-[#172554] dark:text-white">
              3. Data isolation and Row Level Security
            </h2>
            <p className="mt-2">
              Every database table and private storage object is protected by PostgreSQL Row Level Security (RLS) tied to your authenticated user ID. Other users cannot read, modify, or download your documents, notes, or conversations.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-[#172554] dark:text-white">
              4. Private document storage
            </h2>
            <p className="mt-2">
              Uploaded PDFs reside in a private Supabase Storage bucket (<code>brainvault-documents</code>) and are accessed exclusively through short-lived signed URLs issued after verifying ownership.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-[#172554] dark:text-white">
              5. Your control and deletion rights
            </h2>
            <p className="mt-2">
              You may export your profile, document metadata, notes, summaries, and chat history as JSON from Profile &amp; Settings, and you may delete any document, note, summary, or conversation at any time.
            </p>
          </section>
        </div>
      </div>
    </PublicLayout>
  );
}
