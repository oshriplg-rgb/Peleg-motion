/**
 * תמלול דרך OpenAI Whisper API (whisper-1, verbose_json עם word timestamps).
 * שולחים את קובץ הווידאו ישירות (Whisper תומך ב-mp4/webm עד 25MB);
 * אם מותקן ffmpeg — מחלצים אודיו קודם כדי לעמוד במגבלת הגודל.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { Language, TranscriptWord } from '@motion/shared';
import { makeId } from '@motion/shared';

const MAX_UPLOAD = 25 * 1024 * 1024;

function hasFfmpeg(): boolean {
  return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
}

function extractAudio(videoPath: string): string | null {
  if (!hasFfmpeg()) return null;
  const out = videoPath.replace(path.extname(videoPath), '') + '.audio.mp3';
  const res = spawnSync('ffmpeg', [
    '-y', '-i', videoPath, '-vn', '-acodec', 'libmp3lame', '-b:a', '64k', out,
  ], { stdio: 'ignore' });
  return res.status === 0 && fs.existsSync(out) ? out : null;
}

interface WhisperWord { word: string; start: number; end: number }
interface WhisperResponse { text: string; words?: WhisperWord[] }

export async function whisperTranscribe(
  videoPath: string,
  language: Language,
): Promise<TranscriptWord[]> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY לא מוגדר');

  let filePath = videoPath;
  if (fs.statSync(videoPath).size > MAX_UPLOAD) {
    const audio = extractAudio(videoPath);
    if (!audio) {
      throw new Error('הקובץ גדול מ-25MB ו-ffmpeg לא זמין לחילוץ אודיו.');
    }
    filePath = audio;
  }

  const form = new FormData();
  const buf = fs.readFileSync(filePath);
  form.append('file', new Blob([buf]), path.basename(filePath));
  form.append('model', 'whisper-1');
  form.append('language', language);
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'word');

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Whisper API error ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = (await res.json()) as WhisperResponse;
  const words = data.words ?? [];
  if (words.length === 0) throw new Error('התמלול חזר ריק.');
  return words.map((w) => ({
    id: makeId('w'),
    text: w.word.trim(),
    start: w.start,
    end: w.end,
  }));
}
