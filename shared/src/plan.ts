/**
 * בניית תוכנית עריכה (Events) מתוך תמלול מאושר.
 *
 * חשוב (סעיף 6 + 13 במסמך): זה לא מנוע תבניות. ההחלטות נגזרות מהתוכן —
 * מספרים, שאלות, משפטי מפתח והפסקות משפיעים על הדגשות, אנימציות וזומים.
 * כל אירוע נוצר כאובייקט עצמאי בשכבה משלו, וניתן לעריכה נקודתית.
 */

import type {
  AnyEvent,
  EditingLevel,
  Project,
  SubtitleEvent,
  SubtitleWord,
  ZoomEvent,
  InAnimation,
} from './types.js';
import { DEFAULT_SUBTITLE_STYLE } from './types.js';
import { makeId } from './segment.js';

const NUMBER_RE = /\d/;
// מילים "חזקות" בעברית שנוטות להיות מודגשות בעריכת סרטוני דיבור
const POWER_WORDS = new Set([
  'חייבת', 'חייב', 'חייבים', 'הכי', 'באמת', 'בדיוק', 'לעולם', 'תמיד',
  'אסור', 'מוכרחים', 'קריטי', 'סוד', 'טעות', 'שינוי', 'תוצאה', 'תוצאות',
  'כסף', 'זמן', 'בריאות', 'משקל', 'הצלחה', 'כישלון', 'עכשיו', 'היום',
  'חינם', 'מבצע', 'חדש', 'ראשון', 'אחרון',
]);

function stripPunct(s: string): string {
  return s.replace(/[.,!?؛;:״"'()\-–—]/g, '').trim();
}

interface SegmentSignals {
  hasNumber: boolean;
  isQuestion: boolean;
  emphasisCount: number;
  followsPause: boolean; // הפסקה לפני הסגמנט — פתיחת רעיון חדש
}

function analyzeSegment(
  words: { text: string; start: number; end: number }[],
  prevEnd: number | null,
): SegmentSignals {
  const text = words.map((w) => w.text).join(' ');
  return {
    hasNumber: NUMBER_RE.test(text),
    isQuestion: /\?["']?$/.test(text.trim()),
    emphasisCount: words.filter(
      (w) => POWER_WORDS.has(stripPunct(w.text)) || NUMBER_RE.test(w.text),
    ).length,
    followsPause: prevEnd !== null && words[0].start - prevEnd > 0.8,
  };
}

/** בחירת אנימציית כניסה לפי אותות התוכן — לא אותה אנימציה לכל כתובית */
function pickInAnimation(sig: SegmentSignals, level: EditingLevel, index: number): InAnimation {
  if (level === 'minimal') return 'fade';
  if (sig.hasNumber || sig.emphasisCount >= 2) return 'word-pop';
  if (sig.isQuestion) return 'slide-up';
  if (sig.followsPause) return level === 'dynamic' ? 'word-pop' : 'slide-up';
  if (level === 'dynamic') return index % 3 === 2 ? 'karaoke' : 'word-pop';
  return 'karaoke';
}

/** מיקום ברירת מחדל לפי פורמט — בתחתית אך לא על אזור ה-UI של הפלטפורמות */
function defaultPosition(format: Project['format']): { x: number; y: number } {
  switch (format) {
    case '9:16':
      return { x: 50, y: 72 };
    case '1:1':
    case '4:5':
      return { x: 50, y: 80 };
    default:
      return { x: 50, y: 85 };
  }
}

/**
 * בונה את אירועי הכתוביות (+ זומים ברמת עריכה דינמית) מהתמלול המאושר.
 * לא נוגע באירועים שאינם כתוביות אם קיימים (עדכון מקומי, לא Regeneration).
 */
export function buildEditPlan(project: Project): AnyEvent[] {
  const transcript = project.transcript;
  if (!transcript) return project.events;

  const kept = project.events.filter((e) => e.type !== 'subtitle' && e.type !== 'zoom');
  const events: AnyEvent[] = [...kept];
  const pos = defaultPosition(project.format);

  let prevEnd: number | null = null;
  let zoomedIn = false;

  transcript.segments.forEach((seg, i) => {
    const sig = analyzeSegment(seg.words, prevEnd);
    prevEnd = seg.end;

    const words: SubtitleWord[] = seg.words.map((w) => ({
      text: w.text,
      start: w.start,
      end: w.end,
      emphasis:
        POWER_WORDS.has(stripPunct(w.text)) || NUMBER_RE.test(w.text) || undefined,
    }));

    const scopeTags = ['main-subtitle'];
    if (sig.isQuestion) scopeTags.push('question');
    if (sig.hasNumber) scopeTags.push('number');
    if (sig.emphasisCount >= 2) scopeTags.push('key-statement');

    const subtitle: SubtitleEvent = {
      id: makeId('subtitle'),
      type: 'subtitle',
      startTime: seg.start,
      endTime: seg.end,
      layer: 'subtitles',
      scopeTags,
      text: seg.words.map((w) => w.text).join(' '),
      words,
      maxLines: project.settings.maxLines,
      position: { ...pos },
      style: { ...DEFAULT_SUBTITLE_STYLE },
      animation: {
        in: pickInAnimation(sig, project.editingLevel, i),
        out: 'fade',
        duration: 0.25,
      },
      sourceSegmentId: seg.id,
    };
    events.push(subtitle);

    // Motion Scale מבוסס-תוכן: זום פנימה על משפט מפתח, יציאה בהפסקה שאחריו.
    if (project.editingLevel === 'dynamic') {
      const isKeyMoment = sig.emphasisCount >= 2 || (sig.hasNumber && sig.followsPause);
      if (isKeyMoment && !zoomedIn) {
        const zoom: ZoomEvent = {
          id: makeId('zoom'),
          type: 'zoom',
          startTime: seg.start,
          endTime: Math.min(seg.end + 1.5, seg.end + (seg.end - seg.start)),
          layer: 'motion',
          scopeTags: ['content-zoom'],
          scale: sig.hasNumber ? 1.15 : 1.1,
          origin: { x: 50, y: 40 },
          easing: 'ease-in-out',
          reason: sig.hasNumber ? 'מספר/נתון בולט' : 'משפט מפתח',
        };
        events.push(zoom);
        zoomedIn = true;
      } else if (zoomedIn && sig.followsPause) {
        zoomedIn = false;
      }
    }
  });

  events.sort((a, b) => a.startTime - b.startTime);
  return events;
}
