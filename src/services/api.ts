import type {
  BackendConfig,
  LanguageCode,
  TranscriptionPollResponse,
  TranscriptionStartResponse,
  UploadUrlResponse,
} from '../types/andaaz';
import {validateUploadUrl} from '../utils/recipeLogic';

async function readJsonOrThrow<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const message =
      typeof data.error === 'string' && data.error.trim()
        ? data.error
        : `Request failed with status ${response.status}.`;
    const err = new Error(message) as Error & {code?: string; status?: number};
    err.code = typeof data.code === 'string' ? data.code : 'API_ERROR';
    err.status = response.status;
    throw err;
  }
  return data as T;
}

export async function fetchBackendConfig(): Promise<BackendConfig> {
  const res = await fetch('/api/config', {headers: {Accept: 'application/json'}});
  return readJsonOrThrow<BackendConfig>(res);
}

export async function requestUploadUrl(
  filename: string,
  contentType: string,
): Promise<UploadUrlResponse> {
  const res = await fetch('/api/upload-url', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Accept: 'application/json'},
    body: JSON.stringify({filename, content_type: contentType}),
  });
  return readJsonOrThrow<UploadUrlResponse>(res);
}

export function uploadBytesToPresignedUrl(
  uploadUrl: string,
  file: File,
  contentType: string,
  onProgress: (percent: number) => void,
): Promise<void> {
  if (!validateUploadUrl(uploadUrl)) {
    return Promise.reject(new Error('Received an invalid upload URL from the backend.'));
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', contentType);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`Storage upload failed with HTTP ${xhr.status}.`));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading video bytes. Check storage CORS settings.'));
    };

    xhr.onabort = () => {
      reject(new Error('Video upload was cancelled.'));
    };

    xhr.send(file);
  });
}

export async function startTranscriptionJob(
  s3Key: string,
  languageCode: LanguageCode,
): Promise<TranscriptionStartResponse> {
  const res = await fetch('/api/transcriptions', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Accept: 'application/json'},
    body: JSON.stringify({s3_key: s3Key, language_code: languageCode}),
  });
  return readJsonOrThrow<TranscriptionStartResponse>(res);
}

export async function pollTranscriptionJob(jobName: string): Promise<TranscriptionPollResponse> {
  const res = await fetch(`/api/transcriptions/${encodeURIComponent(jobName)}`, {
    headers: {Accept: 'application/json'},
  });
  return readJsonOrThrow<TranscriptionPollResponse>(res);
}

export async function generateRecipeFromTranscript(params: {
  title: string;
  transcript: string;
  visualObservations: unknown[];
}): Promise<unknown> {
  const res = await fetch('/api/recipes/generate', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Accept: 'application/json'},
    body: JSON.stringify({
      title: params.title,
      transcript: params.transcript,
      visual_observations: params.visualObservations,
    }),
  });
  return readJsonOrThrow<unknown>(res);
}
