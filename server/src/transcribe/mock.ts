/**
 * ספק תמלול Mock — לפיתוח ובדיקות בלבד, כשאין מפתח API.
 * מזוהה במפורש כ-mock ב-provider כדי שלא יוצג כתמלול אמיתי.
 */

import type { Language, TranscriptWord } from '@motion/shared';
import { makeId } from '@motion/shared';

const HE_DEMO = `את חייבת להבין דבר אחד חשוב.
רוב האנשים מתחילים דיאטה בלי תוכנית ברורה.
ואז אחרי שבועיים הם מוותרים.
הסוד הוא לא כוח רצון, הסוד הוא שיטה.
שלושה צעדים פשוטים שינו לי את החיים.
צעד ראשון, להגדיר מטרה מדויקת של 5 קילו.
צעד שני, לעקוב כל יום אחרי ההתקדמות.
וצעד שלישי, לא לוותר גם כשקשה.
זה כל הסיפור. פשוט להתחיל היום.`;

const EN_DEMO = `You have to understand one important thing.
Most people start a diet without a clear plan.
Then after two weeks they give up.
The secret is not willpower, the secret is a system.
Three simple steps changed my life.`;

export function mockTranscribe(
  language: Language,
  durationHint = 40,
): TranscriptWord[] {
  const text = language === 'he' ? HE_DEMO : EN_DEMO;
  const sentences = text.split('\n');
  const allWords: string[] = sentences.flatMap((s) => s.trim().split(/\s+/));
  const totalWords = allWords.length;
  // מקצים זמן פרופורציונלי לאורך המילה + הפסקות בסופי משפטים
  const words: TranscriptWord[] = [];
  let t = 0.3;
  const avg = Math.max(0.25, (durationHint - sentences.length * 0.5) / totalWords);
  for (const sentence of sentences) {
    for (const w of sentence.trim().split(/\s+/)) {
      const dur = avg * (0.6 + Math.min(w.length, 10) / 12);
      words.push({
        id: makeId('w'),
        text: w,
        start: Math.round(t * 1000) / 1000,
        end: Math.round((t + dur) * 1000) / 1000,
      });
      t += dur + 0.05;
    }
    t += 0.5; // הפסקה בין משפטים
  }
  return words;
}
