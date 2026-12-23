import {useCallback, useEffect, useRef, useState} from 'react';
import {Header} from './components/Header';
import {Footer} from './components/Footer';
import {LandingView} from './components/LandingView';
import {UploadView} from './components/UploadView';
import {ProcessingView} from './components/ProcessingView';
import {RecipeView} from './components/RecipeView';
import {TimelineView} from './components/TimelineView';
import {DEMO_RECIPE} from './data/demoRecipe';
import {
  fetchBackendConfig,
  generateRecipeFromTranscript,
  pollTranscriptionJob,
  requestUploadUrl,
  startTranscriptionJob,
  uploadBytesToPresignedUrl,
} from './services/api';
import {
  extractTranscriptText,
  normalizeGeneratedRecipe,
  normalizeTranscriptionStatus,
} from './utils/recipeLogic';
import type {
  AndaazRecipe,
  AppView,
  BackendConfig,
  LanguageCode,
  ProcessingState,
} from './types/andaaz';

const INITIAL_PROCESSING: ProcessingState = {
  stage: 'uploading',
  stageStatuses: {
    uploading: 'pending',
    transcribing: 'pending',
    matching: 'pending',
    writing: 'pending',
  },
  uploadProgress: 0,
  statusMessage: 'Ready to begin.',
  isDemoWalkthrough: false,
  startedAt: 0,
};

export default function App() {
  const [view, setView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' ? 'recipe' : 'landing';
  });
  const [config, setConfig] = useState<BackendConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [recipe, setRecipe] = useState<AndaazRecipe>(DEMO_RECIPE);
  const [processing, setProcessing] = useState<ProcessingState>(INITIAL_PROCESSING);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [activeTimestampSec, setActiveTimestampSec] = useState<number | null>(null);
  const [highlightedStepNumber, setHighlightedStepNumber] = useState<number | null>(null);

  const lastSubmissionRef = useRef<{
    file: File;
    title: string;
    languageCode: LanguageCode;
  } | null>(null);
  const cancelledRef = useRef(false);
  const demoTimersRef = useRef<number[]>([]);

  useEffect(() => {
    let active = true;
    fetchBackendConfig()
      .then((data) => {
        if (active) setConfig(data);
      })
      .catch((err) => {
        if (active) setConfigError(err instanceof Error ? err.message : 'Config unavailable');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      demoTimersRef.current.forEach((id) => window.clearTimeout(id));
      if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    };
  }, [localVideoUrl]);

  const clearDemoTimers = () => {
    demoTimersRef.current.forEach((id) => window.clearTimeout(id));
    demoTimersRef.current = [];
  };

  const navigate = useCallback((next: AppView) => {
    setView(next);
    window.scrollTo({top: 0, behavior: 'smooth'});
  }, []);

  const openSampleRecipe = useCallback(() => {
    clearDemoTimers();
    cancelledRef.current = true;
    setRecipe(DEMO_RECIPE);
    setHighlightedStepNumber(null);
    setActiveTimestampSec(null);
    navigate('recipe');
  }, [navigate]);

  const runDemoWalkthrough = useCallback(() => {
    clearDemoTimers();
    cancelledRef.current = true;
    setView('processing');
    window.scrollTo({top: 0, behavior: 'smooth'});

    setProcessing({
      stage: 'uploading',
      stageStatuses: {
        uploading: 'active',
        transcribing: 'pending',
        matching: 'pending',
        writing: 'pending',
      },
      uploadProgress: 60,
      statusMessage: 'Demo walkthrough: stepping through how an MP4 upload progresses.',
      isDemoWalkthrough: true,
      startedAt: Date.now(),
    });

    demoTimersRef.current.push(
      window.setTimeout(() => {
        setProcessing((prev) => ({
          ...prev,
          stage: 'transcribing',
          uploadProgress: 100,
          stageStatuses: {
            uploading: 'done',
            transcribing: 'active',
            matching: 'pending',
            writing: 'pending',
          },
          statusMessage: 'Demo walkthrough: simulating Amazon Transcribe polling status.',
        }));
      }, 900),
      window.setTimeout(() => {
        setProcessing((prev) => ({
          ...prev,
          stage: 'matching',
          stageStatuses: {
            uploading: 'done',
            transcribing: 'done',
            matching: 'active',
            writing: 'pending',
          },
          statusMessage: 'Demo walkthrough: pairing spoken Hindi moments with sample observations.',
        }));
      }, 1800),
      window.setTimeout(() => {
        setProcessing((prev) => ({
          ...prev,
          stage: 'writing',
          stageStatuses: {
            uploading: 'done',
            transcribing: 'done',
            matching: 'done',
            writing: 'active',
          },
          statusMessage: 'Demo walkthrough: opening the clearly labelled sample recipe.',
        }));
      }, 2600),
      window.setTimeout(() => {
        setRecipe(DEMO_RECIPE);
        navigate('recipe');
      }, 3300),
    );
  }, [navigate]);

  const runLivePipeline = useCallback(
    async (params: {file: File; title: string; languageCode: LanguageCode}) => {
      clearDemoTimers();
      cancelledRef.current = false;
      lastSubmissionRef.current = params;
      setIsSubmitting(true);

      // Keep local object URL for timeline video scrubbing without storing video bytes remotely inside browser storage
      setLocalVideoUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(params.file);
      });

      setProcessing({
        stage: 'uploading',
        stageStatuses: {
          uploading: 'active',
          transcribing: 'pending',
          matching: 'pending',
          writing: 'pending',
        },
        uploadProgress: 0,
        statusMessage: 'Requesting a short-lived upload URL from the backend…',
        isDemoWalkthrough: false,
        startedAt: Date.now(),
      });
      setView('processing');
      window.scrollTo({top: 0, behavior: 'smooth'});

      try {
        // 1. Request presigned upload URL
        const uploadMeta = await requestUploadUrl(params.file.name, 'video/mp4');
        if (cancelledRef.current) return;

        if (!uploadMeta.upload_url || !uploadMeta.s3_key) {
          throw new Error('Backend upload-url response was missing upload_url or s3_key.');
        }

        // 2. PUT bytes directly to presigned URL with matching Content-Type
        setProcessing((prev) => ({
          ...prev,
          s3Key: uploadMeta.s3_key,
          statusMessage: 'Uploading MP4 video directly to storage…',
        }));

        await uploadBytesToPresignedUrl(
          uploadMeta.upload_url,
          params.file,
          'video/mp4',
          (percent) => {
            if (!cancelledRef.current) {
              setProcessing((prev) => ({...prev, uploadProgress: percent}));
            }
          },
        );
        if (cancelledRef.current) return;

        // 3. Start transcription job
        setProcessing((prev) => ({
          ...prev,
          stage: 'transcribing',
          uploadProgress: 100,
          stageStatuses: {
            uploading: 'done',
            transcribing: 'active',
            matching: 'pending',
            writing: 'pending',
          },
          statusMessage: 'Starting transcription job on the backend…',
        }));

        const startRes = await startTranscriptionJob(uploadMeta.s3_key, params.languageCode);
        if (cancelledRef.current) return;
        const jobName = startRes.job_name;
        if (!jobName) {
          throw new Error('Backend transcriptions response was missing job_name.');
        }

        setProcessing((prev) => ({
          ...prev,
          jobName,
          statusMessage: 'Transcribing spoken cooking instructions. Checking job status…',
        }));

        // 4. Poll transcription status until complete
        let transcript = '';
        const maxAttempts = 60;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          await new Promise((r) => setTimeout(r, attempt === 0 ? 1500 : 3000));
          if (cancelledRef.current) return;

          const poll = await pollTranscriptionJob(jobName);
          const status = normalizeTranscriptionStatus(poll.status);
          if (status === 'failed') {
            throw new Error(
              poll.failure_reason || poll.error || 'Transcription job failed on the backend.',
            );
          }
          if (status === 'completed') {
            transcript = extractTranscriptText(poll);
            break;
          }
          setProcessing((prev) => ({
            ...prev,
            statusMessage: `Transcribing audio (check ${attempt + 1})…`,
          }));
        }

        if (!transcript) {
          throw new Error(
            'Transcription completed without returning readable transcript text, or polling timed out.',
          );
        }

        // 5. Matching cooking moments (no fabricated visual observations if none are returned)
        setProcessing((prev) => ({
          ...prev,
          stage: 'matching',
          stageStatuses: {
            uploading: 'done',
            transcribing: 'done',
            matching: 'active',
            writing: 'pending',
          },
          statusMessage:
            'Preparing transcript moments for recipe drafting (no vision service configured yet).',
        }));

        const visualObservations: unknown[] = [];

        // 6. Generate recipe via FastAPI Strands endpoint
        setProcessing((prev) => ({
          ...prev,
          stage: 'writing',
          stageStatuses: {
            uploading: 'done',
            transcribing: 'done',
            matching: 'done',
            writing: 'active',
          },
          statusMessage: 'Writing recipe while preserving sensory cues and uncertain quantities…',
        }));

        const rawRecipe = await generateRecipeFromTranscript({
          title: params.title,
          transcript,
          visualObservations,
        });
        if (cancelledRef.current) return;

        const normalized = normalizeGeneratedRecipe(rawRecipe, {
          title: params.title,
          languageCode: params.languageCode,
          transcript,
          visualObservations,
        });

        setRecipe(normalized);
        setHighlightedStepNumber(null);
        setActiveTimestampSec(null);
        navigate('recipe');
      } catch (err) {
        if (cancelledRef.current) return;
        const message = err instanceof Error ? err.message : 'Unexpected processing error.';
        setProcessing((prev) => ({
          ...prev,
          error: message,
          statusMessage: 'Processing stopped before finishing. Review the error below to retry.',
          stageStatuses: {
            ...prev.stageStatuses,
            [prev.stage]: 'error',
          },
        }));
      } finally {
        setIsSubmitting(false);
      }
    },
    [navigate],
  );

  const handleJumpToTimeline = useCallback(
    (_stepNumber: number, startSec: number) => {
      setActiveTimestampSec(startSec);
      navigate('timeline');
    },
    [navigate],
  );

  const handleJumpToRecipeStep = useCallback(
    (stepNumber: number) => {
      setHighlightedStepNumber(stepNumber);
      setView('recipe');
      window.setTimeout(() => {
        const el = document.getElementById(`recipe-step-${stepNumber}`);
        el?.scrollIntoView({behavior: 'smooth', block: 'center'});
      }, 60);
    },
    [],
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF6EF] text-[#30251F]">
      <Header activeView={view} onNavigate={navigate} hasRecipe={Boolean(recipe)} />

      <main className="flex-1">
        {view === 'landing' && (
          <LandingView
            onStartUpload={() => navigate('upload')}
            onOpenDemo={openSampleRecipe}
            backendConfigured={config?.backendConfigured ?? null}
          />
        )}

        {view === 'upload' && (
          <UploadView
            config={config}
            configError={configError}
            isSubmitting={isSubmitting}
            uploadProgress={processing.uploadProgress}
            onSubmitLive={runLivePipeline}
            onRunDemoWalkthrough={runDemoWalkthrough}
            onOpenSampleRecipe={openSampleRecipe}
          />
        )}

        {view === 'processing' && (
          <ProcessingView
            state={processing}
            onRetry={() => {
              if (lastSubmissionRef.current) {
                runLivePipeline(lastSubmissionRef.current);
              } else {
                navigate('upload');
              }
            }}
            onBackToUpload={() => {
              cancelledRef.current = true;
              clearDemoTimers();
              setIsSubmitting(false);
              navigate('upload');
            }}
            onOpenSampleRecipe={openSampleRecipe}
          />
        )}

        {view === 'recipe' && (
          <RecipeView
            recipe={recipe}
            highlightedStepNumber={highlightedStepNumber}
            onOpenTimeline={() => {
              setActiveTimestampSec(null);
              navigate('timeline');
            }}
            onJumpToTimeline={handleJumpToTimeline}
            onGoToUpload={() => navigate('upload')}
          />
        )}

        {view === 'timeline' && (
          <TimelineView
            recipe={recipe}
            localVideoUrl={localVideoUrl}
            activeTimestampSec={activeTimestampSec}
            onJumpToRecipeStep={handleJumpToRecipeStep}
            onGoToUpload={() => navigate('upload')}
          />
        )}
      </main>

      <Footer onNavigate={navigate} />
    </div>
  );
}
