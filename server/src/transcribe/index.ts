import type { Language, TranscriptWord } from '@motion/shared';
import { whisperTranscribe } from './openai.js';
import { mockTranscribe } from './mock.js';

export interface TranscribeResult {
  provider: string;
  words: TranscriptWord[];
}

export function availableProviders(): string[] {
  const providers: string[] = [];
  if (process.env.OPENAI_API_KEY) providers.push('openai-whisper');
  providers.push('mock');
  return providers;
}

export async function transcribe(
  videoPath: string,
  language: Language,
  provider?: string,
  durationHint?: number,
): Promise<TranscribeResult> {
  const chosen = provider ?? (process.env.OPENAI_API_KEY ? 'openai-whisper' : 'mock');
  switch (chosen) {
    case 'openai-whisper':
      return { provider: chosen, words: await whisperTranscribe(videoPath, language) };
    case 'mock':
      return { provider: chosen, words: mockTranscribe(language, durationHint) };
    default:
      throw new Error(`ספק תמלול לא מוכר: ${chosen}`);
  }
}
