import React from 'react';
import { AlertCircle } from 'lucide-react';
import { supabaseConfigError } from '../lib/supabase';

export function SupabaseConfigNotice() {
  if (!supabaseConfigError) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
      <div>
        <p className="font-semibold">Supabase connection required</p>
        <p className="mt-0.5">{supabaseConfigError}</p>
      </div>
    </div>
  );
}
