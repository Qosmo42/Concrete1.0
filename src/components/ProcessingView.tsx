import {AlertCircle, ArrowLeft, Check, Loader2, RotateCcw} from 'lucide-react';
import type {ProcessingStageId, ProcessingState} from '../types/andaaz';
import {DemoNoticeBar} from './EvidenceMarkers';

interface ProcessingViewProps {
  state: ProcessingState;
  onRetry: () => void;
  onBackToUpload: () => void;
  onOpenSampleRecipe: () => void;
}

const STAGES: Array<{id: ProcessingStageId; label: string; description: string}> = [
  {
    id: 'uploading',
    label: 'Uploading',
    description: 'Sending your MP4 directly to the presigned storage URL with matching content type.',
  },
  {
    id: 'transcribing',
    label: 'Transcribing',
    description: 'Polling the FastAPI transcription job until spoken Hindi or English text completes.',
  },
  {
    id: 'matching',
    label: 'Matching cooking moments',
    description: 'Checking timestamps and visual observation payload (never fabricating vision cues).',
  },
  {
    id: 'writing',
    label: 'Writing recipe',
    description: 'Drafting ingredients, plain-language steps, and explicit Measured / Estimated / Unknown labels.',
  },
];

export function ProcessingView({
  state,
  onRetry,
  onBackToUpload,
  onOpenSampleRecipe,
}: ProcessingViewProps) {
  const hasError = Boolean(state.error);

  return (
    <div className="max-w-3xl mx-auto px-5 sm:px-8 py-12 lg:py-20">
      {state.isDemoWalkthrough && (
        <div className="mb-8">
          <DemoNoticeBar onSwitchToUpload={onBackToUpload} />
        </div>
      )}

      <div className="mb-10">
        <p className="text-xs font-medium text-[#5D4E44] mb-2">
          {state.isDemoWalkthrough ? 'Sample walkthrough' : 'Live processing'}
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-medium text-[#30251F] leading-tight">
          {hasError
            ? 'Processing paused'
            : state.isDemoWalkthrough
              ? 'Previewing how a video becomes a recipe'
              : 'Preparing your family recipe'}
        </h1>
        <p className="mt-3 text-base text-[#5D4E44] leading-relaxed" aria-live="polite">
          {state.statusMessage}
        </p>
      </div>

      {/* Stage progression list */}
      <ol className="divide-y divide-[#E0D4C2] border-y border-[#E0D4C2]">
        {STAGES.map((stage, idx) => {
          const status = state.stageStatuses[stage.id];
          const isCurrent = status === 'active';
          const isDone = status === 'done';
          const isErr = status === 'error';

          return (
            <li
              key={stage.id}
              className={`py-6 flex items-start gap-4 transition-colors ${
                isCurrent ? 'bg-[#F2ECE1]/60 -mx-4 px-4 rounded-md' : ''
              }`}
            >
              <div
                aria-hidden="true"
                className={`mt-0.5 w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs font-mono tabular-nums border ${
                  isDone
                    ? 'bg-[#7A8B68] border-[#7A8B68] text-[#FAF6EF]'
                    : isErr
                      ? 'bg-[#A64B32] border-[#A64B32] text-[#FAF6EF]'
                      : isCurrent
                        ? 'border-[#A64B32] text-[#A64B32] bg-[#FAF6EF]'
                        : 'border-[#CFC0AA] text-[#5D4E44] bg-transparent'
                }`}
              >
                {isDone ? (
                  <Check className="w-4 h-4" />
                ) : isErr ? (
                  <AlertCircle className="w-4 h-4" />
                ) : isCurrent ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <span>{idx + 1}</span>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2
                    className={`font-display text-lg font-medium ${
                      status === 'pending' ? 'text-[#5D4E44]' : 'text-[#30251F]'
                    }`}
                  >
                    {stage.label}
                  </h2>
                  <span className="text-xs font-medium text-[#5D4E44]">
                    {isDone
                      ? 'Complete'
                      : isErr
                        ? 'Needs attention'
                        : isCurrent
                          ? stage.id === 'uploading' && !state.isDemoWalkthrough
                            ? `${state.uploadProgress}%`
                            : 'In progress'
                          : 'Waiting'}
                  </span>
                </div>
                <p className="mt-1 text-sm text-[#5D4E44] leading-relaxed">{stage.description}</p>

                {stage.id === 'uploading' && isCurrent && !state.isDemoWalkthrough && (
                  <div className="mt-3 w-full h-1.5 bg-[#E0D4C2] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#A64B32] transition-all duration-200"
                      style={{width: `${state.uploadProgress}%`}}
                    />
                  </div>
                )}

                {stage.id === 'transcribing' && state.jobName && (
                  <p className="mt-2 font-mono text-xs text-[#5D4E44] break-all">
                    Job: {state.jobName}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {hasError && (
        <div
          role="alert"
          className="mt-8 bg-[#A64B32]/8 border border-[#A64B32]/35 rounded-lg p-5 space-y-3"
        >
          <div className="flex items-start gap-2.5 text-[#30251F]">
            <AlertCircle className="w-5 h-5 text-[#A64B32] mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold">Could not complete live processing</h3>
              <p className="text-sm text-[#5D4E44] mt-1 leading-relaxed">{state.error}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#FAF6EF] bg-[#A64B32] hover:bg-[#883B26] rounded-md transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Retry</span>
            </button>
            <button
              type="button"
              onClick={onOpenSampleRecipe}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#30251F] border border-[#CFC0AA] hover:bg-[#F2ECE1] rounded-md transition-colors cursor-pointer"
            >
              Open sample recipe instead
            </button>
          </div>
        </div>
      )}

      <div className="mt-8 flex items-center justify-between">
        <button
          type="button"
          onClick={onBackToUpload}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5D4E44] hover:text-[#30251F] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to upload</span>
        </button>
      </div>
    </div>
  );
}
