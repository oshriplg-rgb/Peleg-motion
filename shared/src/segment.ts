/**
 * חלוקת מילים מתומללות לסגמנטים של כתוביות.
 *
 * עקרונות (עדיפות ראשונה בסעיף 12):
 * - חיתוך טבעי: קודם לפי הפסקות בדיבור ופיסוק, לא לפי ספירה עיוורת.
 * - שליטה במספר מילים לשורה ובמספר שורות.
 * - אין חיתוך באמצע צירוף קצר (מילה בת אות-שתיים נצמדת לבאה אחריה).
 */

import type { TranscriptSegment, TranscriptWord } from './types.js';

export interface SegmentOptions {
  maxWordsPerLine: number;
  maxLines: number;
  /** הפסקה בדיבור (שניות) שנחשבת גבול משפט */
  pauseThreshold?: number;
  /** משך מקסימלי לכתובית אחת (שניות) */
  maxDuration?: number;
}

const DEFAULTS = { pauseThreshold: 0.6, maxDuration: 5 };

const SENTENCE_END = /[.!?…]["']?$/;
const CLAUSE_END = /[,;:،؛]["']?$/;

/** מילים קצרות בעברית שלא נשארות לבד בסוף שורה/סגמנט */
const HE_CLITICS = new Set([
  'של', 'את', 'עם', 'על', 'אל', 'לא', 'זה', 'זו', 'גם', 'אם', 'כי', 'או',
  'רק', 'עד', 'מה', 'מי', 'כל', 'אז', 'כן', 'הוא', 'היא', 'יש', 'אין',
]);

let segCounter = 0;
export function makeId(prefix: string): string {
  segCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${segCounter}`;
}

export function segmentWords(
  words: TranscriptWord[],
  opts: SegmentOptions,
): TranscriptSegment[] {
  const pauseThreshold = opts.pauseThreshold ?? DEFAULTS.pauseThreshold;
  const maxDuration = opts.maxDuration ?? DEFAULTS.maxDuration;
  const maxWords = Math.max(1, opts.maxWordsPerLine) * Math.max(1, opts.maxLines);

  const segments: TranscriptSegment[] = [];
  let current: TranscriptWord[] = [];

  const flush = () => {
    if (current.length === 0) return;
    segments.push({
      id: makeId('seg'),
      words: current,
      start: current[0].start,
      end: current[current.length - 1].end,
    });
    current = [];
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    current.push(w);
    const next = words[i + 1];
    const isLast = !next;

    if (isLast) {
      flush();
      break;
    }

    const gap = next.start - w.end;
    const duration = w.end - current[0].start;
    const sentenceEnd = SENTENCE_END.test(w.text);
    const clauseEnd = CLAUSE_END.test(w.text);
    const full = current.length >= maxWords;
    const tooLong = duration >= maxDuration;

    const endsOnClitic = HE_CLITICS.has(stripPunct(w.text));

    const shouldBreak =
      sentenceEnd ||
      gap >= pauseThreshold ||
      (clauseEnd && current.length >= Math.ceil(maxWords / 2)) ||
      full ||
      tooLong;

    if (shouldBreak) {
      // מילת עזר קצרה לא נשארת בסוף סגמנט — עוברת לפתוח את הסגמנט הבא
      // (אלא אם הדובר באמת עצר אחריה או שזה סוף משפט)
      let carry: TranscriptWord | undefined;
      if (endsOnClitic && !sentenceEnd && gap < pauseThreshold && current.length > 1) {
        carry = current.pop();
      }
      flush();
      if (carry) current.push(carry);
    }
  }

  return segments;
}

/** חלוקת מילות סגמנט לשורות תצוגה (עד maxLines) */
export function splitToLines(
  words: { text: string }[],
  maxWordsPerLine: number,
  maxLines: number,
): string[][] {
  const lines: string[][] = [];
  const total = words.length;
  const neededLines = Math.min(maxLines, Math.ceil(total / Math.max(1, maxWordsPerLine)));
  const perLine = Math.ceil(total / neededLines);

  let line: string[] = [];
  for (const w of words) {
    line.push(w.text);
    if (line.length >= perLine && lines.length < neededLines - 1) {
      lines.push(line);
      line = [];
    }
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

function stripPunct(s: string): string {
  return s.replace(/[.,!?؛;:״"'()\-–—]/g, '').trim();
}

// ---------- פעולות עריכת תמלול (מסך 2) ----------

export function mergeSegments(
  segments: TranscriptSegment[],
  firstId: string,
): TranscriptSegment[] {
  const idx = segments.findIndex((s) => s.id === firstId);
  if (idx < 0 || idx >= segments.length - 1) return segments;
  const a = segments[idx];
  const b = segments[idx + 1];
  const merged: TranscriptSegment = {
    id: makeId('seg'),
    words: [...a.words, ...b.words],
    start: a.start,
    end: b.end,
  };
  return [...segments.slice(0, idx), merged, ...segments.slice(idx + 2)];
}

export function splitSegment(
  segments: TranscriptSegment[],
  segmentId: string,
  wordIndex: number, // הפיצול אחרי המילה באינדקס הזה
): TranscriptSegment[] {
  const idx = segments.findIndex((s) => s.id === segmentId);
  if (idx < 0) return segments;
  const seg = segments[idx];
  if (wordIndex < 0 || wordIndex >= seg.words.length - 1) return segments;
  const wordsA = seg.words.slice(0, wordIndex + 1);
  const wordsB = seg.words.slice(wordIndex + 1);
  const a: TranscriptSegment = {
    id: makeId('seg'),
    words: wordsA,
    start: wordsA[0].start,
    end: wordsA[wordsA.length - 1].end,
  };
  const b: TranscriptSegment = {
    id: makeId('seg'),
    words: wordsB,
    start: wordsB[0].start,
    end: wordsB[wordsB.length - 1].end,
  };
  return [...segments.slice(0, idx), a, b, ...segments.slice(idx + 1)];
}

/** עדכון טקסט של סגמנט — שומר תזמונים ע״י מיפוי לפי מיקום */
export function updateSegmentText(
  segments: TranscriptSegment[],
  segmentId: string,
  newText: string,
): TranscriptSegment[] {
  return segments.map((seg) => {
    if (seg.id !== segmentId) return seg;
    const newWords = newText.trim().split(/\s+/).filter(Boolean);
    if (newWords.length === 0) return seg;
    const start = seg.start;
    const end = seg.end;
    const words: TranscriptWord[] = newWords.map((text, i) => {
      const old = seg.words[Math.min(i, seg.words.length - 1)];
      // אם מספר המילים זהה — שומרים תזמון מקורי; אחרת מפזרים ליניארית
      if (newWords.length === seg.words.length) {
        return { id: old.id, text, start: old.start, end: old.end };
      }
      return {
        id: makeId('w'),
        text,
        start: start + ((end - start) * i) / newWords.length,
        end: start + ((end - start) * (i + 1)) / newWords.length,
      };
    });
    return { ...seg, words };
  });
}

export function nudgeSegmentTiming(
  segments: TranscriptSegment[],
  segmentId: string,
  startDelta: number,
  endDelta: number,
): TranscriptSegment[] {
  return segments.map((seg) => {
    if (seg.id !== segmentId) return seg;
    const start = Math.max(0, seg.start + startDelta);
    const end = Math.max(start + 0.2, seg.end + endDelta);
    const scale = (end - start) / Math.max(0.001, seg.end - seg.start);
    const words = seg.words.map((w) => ({
      ...w,
      start: Math.round((start + (w.start - seg.start) * scale) * 1000) / 1000,
      end: Math.round((start + (w.end - seg.start) * scale) * 1000) / 1000,
    }));
    return { ...seg, words, start, end };
  });
}
