import {useRef, useState, type ChangeEvent, type DragEvent, type FormEvent} from 'react';
import {AlertCircle, CheckCircle2, Film, Upload, X} from 'lucide-react';
import type {BackendConfig, LanguageCode} from '../types/andaaz';
import {DEFAULT_MAX_UPLOAD_BYTES, formatFileSize, validateVideoFile} from '../utils/recipeLogic';

interface UploadViewProps {
  config: BackendConfig | null;
  configError: string | null;
  isSubmitting: boolean;
  uploadProgress: number;
  onSubmitLive: (params: {file: File; title: string; languageCode: LanguageCode}) => void;
  onRunDemoWalkthrough: () => void;
  onOpenSampleRecipe: () => void;
}

export function UploadView({
  config,
  configError,
  isSubmitting,
  uploadProgress,
  onSubmitLive,
  onRunDemoWalkthrough,
  onOpenSampleRecipe,
}: UploadViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [languageCode, setLanguageCode] = useState<LanguageCode>('hi-IN');
  const [consentChecked, setConsentChecked] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const maxBytes = config?.maxUploadBytes ?? DEFAULT_MAX_UPLOAD_BYTES;
  const backendReady = config?.backendConfigured === true;

  const applyFile = (file: File | null) => {
    setFormError(null);
    if (!file) {
      setSelectedFile(null);
      setFileError(null);
      return;
    }
    const result = validateVideoFile(file, maxBytes);
    if (!result.valid) {
      setSelectedFile(null);
      setFileError(result.error || 'Please choose a valid MP4 video file.');
      return;
    }
    setFileError(null);
    setSelectedFile(file);
    if (!title.trim()) {
      const cleanedName = file.name.replace(/\.mp4$/i, '').replace(/[_-]+/g, ' ').trim();
      setTitle(cleanedName.slice(0, 80));
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    applyFile(e.target.files?.[0] ?? null);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    applyFile(file);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const validation = validateVideoFile(selectedFile, maxBytes);
    if (!validation.valid || !selectedFile) {
      setFileError(validation.error || 'Please select an MP4 cooking video.');
      return;
    }
    if (!title.trim()) {
      setFormError('Please enter a short recipe title before uploading.');
      return;
    }
    if (!consentChecked) {
      setFormError(
        'Please confirm you have permission to upload and transcribe this family video.',
      );
      return;
    }
    if (!backendReady) {
      setFormError(
        'The live FastAPI backend is not configured on this server yet. Set ANDAAZ_API_BASE_URL or use the Demo Mode walkthrough below.',
      );
      return;
    }

    onSubmitLive({file: selectedFile, title: title.trim(), languageCode});
  };

  return (
    <div className="max-w-4xl mx-auto px-5 sm:px-8 py-9 lg:py-11">
      <div className="mb-7">
        <p className="text-xs font-medium text-[#5D4E44] mb-2">Upload a video</p>
        <h1 className="font-display text-3xl sm:text-4xl font-medium text-[#30251F] leading-tight">
          Turn a family cooking video into a recipe
        </h1>
        <p className="mt-3 text-base text-[#5D4E44] leading-relaxed max-w-2xl">
          Upload an MP4 clip recorded in your kitchen. Audio is transcribed through your configured
          FastAPI backend so spoken Hindi or English cues stay intact alongside honest quantity
          labels.
        </p>
      </div>

      {/* Backend connection honesty note */}
      <div
        role="status"
        className={`mb-6 rounded-lg px-4 py-3 border text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          backendReady
            ? 'bg-[#7A8B68]/10 border-[#7A8B68]/40 text-[#30251F]'
            : 'bg-[#F2ECE1] border-[#CFC0AA] text-[#30251F]'
        }`}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          {backendReady ? (
            <CheckCircle2 className="w-4 h-4 text-[#4F5E41] mt-0.5 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-4 h-4 text-[#A64B32] mt-0.5 shrink-0" aria-hidden="true" />
          )}
          <p className="leading-snug">
            {configError ? (
              <>Unable to check backend configuration right now. You can still explore Demo Mode.</>
            ) : backendReady ? (
              <>
                <strong className="font-semibold">Live backend ready:</strong> Uploads proxy
                securely to your configured FastAPI server (AWS credentials never reach the
                browser).
              </>
            ) : (
              <>
                <strong className="font-semibold">Demo Mode active:</strong>{' '}
                <code className="font-mono text-[11px] bg-[#FAF6EF] px-1.5 py-0.5 rounded border border-[#E0D4C2] break-all">
                  ANDAAZ_API_BASE_URL
                </code>{' '}
                is not set on the server. Live AWS uploads are paused — you can validate an MP4
                locally or preview the clearly labelled sample walkthrough.
              </>
            )}
          </p>
        </div>

        {!backendReady && (
          <button
            type="button"
            onClick={onOpenSampleRecipe}
            className="text-sm font-medium text-[#A64B32] hover:text-[#883B26] underline underline-offset-4 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
          >
            View sample recipe
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        {/* MP4 Dropzone */}
        <div>
          <label
            htmlFor="video-upload-input"
            className="block text-sm font-medium text-[#30251F] mb-2"
          >
            Cooking video file (MP4, up to {formatFileSize(maxBytes)})
          </label>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`rounded-lg border border-dashed p-6 sm:p-7 text-center transition-colors ${
              isDragging
                ? 'border-[#A64B32] bg-[#A64B32]/5'
                : fileError
                  ? 'border-[#A64B32] bg-[#A64B32]/5'
                  : 'border-[#CFC0AA] bg-[#F2ECE1]/70 hover:bg-[#F2ECE1]'
            }`}
          >
            <input
              ref={fileInputRef}
              id="video-upload-input"
              type="file"
              accept="video/mp4,.mp4"
              onChange={handleFileChange}
              disabled={isSubmitting}
              className="sr-only"
            />

            {selectedFile ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left max-w-xl mx-auto bg-[#FAF6EF] border border-[#E0D4C2] rounded-md px-4 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <Film className="w-5 h-5 text-[#A64B32] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#30251F] truncate">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-[#5D4E44] font-mono tabular-nums mt-0.5">
                      {formatFileSize(selectedFile.size)} · video/mp4
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    applyFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  disabled={isSubmitting}
                  aria-label="Remove selected video"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#5D4E44] hover:text-[#A64B32] whitespace-nowrap shrink-0 self-end sm:self-center cursor-pointer disabled:opacity-40"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <Upload className="w-7 h-7 text-[#A64B32] mx-auto" aria-hidden="true" />
                <div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isSubmitting}
                    className="text-sm font-medium text-[#A64B32] hover:text-[#883B26] underline underline-offset-4 cursor-pointer"
                  >
                    Choose an MP4 file from your device
                  </button>
                  <p className="text-xs text-[#5D4E44] mt-1">
                    or drag and drop your kitchen recording here
                  </p>
                </div>
              </div>
            )}
          </div>

          {fileError && (
            <p role="alert" className="mt-2 text-sm text-[#A64B32] flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{fileError}</span>
            </p>
          )}
        </div>

        {/* Dish Title + Language Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <label htmlFor="recipe-title" className="block text-sm font-medium text-[#30251F] mb-2">
              Dish title
            </label>
            <input
              id="recipe-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setFormError(null);
              }}
              placeholder="e.g. Dadi's Everyday Dal Tadka"
              maxLength={160}
              disabled={isSubmitting}
              className="w-full px-3.5 py-2.5 text-sm text-[#30251F] placeholder:text-[#75655A] bg-[#FAF6EF] border border-[#CFC0AA] rounded-md focus:border-[#A64B32] disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="language-select"
              className="block text-sm font-medium text-[#30251F] mb-2"
            >
              Spoken language
            </label>
            <select
              id="language-select"
              value={languageCode}
              onChange={(e) => setLanguageCode(e.target.value as LanguageCode)}
              disabled={isSubmitting}
              className="w-full px-3.5 py-2.5 text-sm text-[#30251F] bg-[#FAF6EF] border border-[#CFC0AA] rounded-md focus:border-[#A64B32] disabled:opacity-60"
            >
              <option value="hi-IN">Hindi — India (hi-IN)</option>
              <option value="en-US">English — US (en-US)</option>
            </select>
          </div>
        </div>

        {/* Consent Note */}
        <div className="border-t border-[#E0D4C2] pt-6">
          <div className="flex items-start gap-3">
            <input
              id="upload-consent"
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => {
                setConsentChecked(e.target.checked);
                setFormError(null);
              }}
              disabled={isSubmitting}
              className="mt-1 w-4 h-4 accent-[#A64B32] rounded cursor-pointer shrink-0"
            />
            <label
              htmlFor="upload-consent"
              className="text-sm text-[#5D4E44] leading-relaxed cursor-pointer"
            >
              I confirm everyone speaking or appearing in this video consented to uploading it to
              the configured backend for transcription and recipe drafting. Raw video files are sent
              directly via a short-lived presigned URL to storage.
            </label>
          </div>
        </div>

        {/* Progress Bar when uploading */}
        {isSubmitting && (
          <div aria-live="polite" className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[#5D4E44]">
              <span>Uploading video bytes…</span>
              <span className="font-mono tabular-nums">{uploadProgress}%</span>
            </div>
            <div className="w-full h-2 bg-[#E0D4C2] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#A64B32] transition-all duration-200"
                style={{width: `${uploadProgress}%`}}
              />
            </div>
          </div>
        )}

        {formError && (
          <p role="alert" className="text-sm text-[#A64B32] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </p>
        )}

        {/* Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 pt-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center justify-center px-6 py-3 text-sm font-medium text-[#FAF6EF] bg-[#A64B32] hover:bg-[#883B26] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? 'Uploading…' : 'Upload & start recipe'}
          </button>

          <button
            type="button"
            onClick={onRunDemoWalkthrough}
            disabled={isSubmitting}
            className="inline-flex items-center justify-center px-5 py-3 text-sm font-medium text-[#30251F] border border-[#CFC0AA] hover:border-[#30251F] hover:bg-[#F2ECE1] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Preview sample walkthrough (Demo Mode)
          </button>
        </div>
      </form>
    </div>
  );
}
