import { GoogleGenAI } from '@google/genai';
import { GEMINI_API_KEY } from './config';

// Dedicated v1beta client for Gemini 3.8 TTS (per gemini-api speech_and_audio guidance)
const audioAi = GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

export interface TtsResult {
  ok: boolean;
  audioBase64?: string;
  mimeType?: string;
  error?: string;
}

export async function synthesizeHumanSpeech(
  text: string,
  language?: string
): Promise<TtsResult> {
  if (!audioAi) {
    return { ok: false, error: 'GEMINI_API_KEY is not configured for Gemini TTS.' };
  }

  const cleanText = text.replace(/[`*_#<>]/g, '').trim().slice(0, 600);
  if (!cleanText) {
    return { ok: false, error: 'Empty text.' };
  }

  const speechLang =
    language ||
    (/[\u0600-\u06FF]/.test(cleanText)
      ? 'ur-PK'
      : /[\u0900-\u097F]/.test(cleanText)
      ? 'hi-IN'
      : 'en-US');

  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: cleanText,
          annotations: [
            {
              type: 'speech_metadata',
              style:
                'Warm, calm, articulate, natural human personal assistant speaking conversationally with slight natural pauses',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: speechLang,
            voice: 'Charon',
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      return { ok: false, error: 'TTS model returned no audio output.' };
    }

    return {
      ok: true,
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    };
  } catch (err) {
    return { ok: false, error: (err as Error).message || 'TTS generation failed.' };
  }
}
