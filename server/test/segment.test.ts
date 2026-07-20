import { describe, expect, it } from 'vitest';
import type { TranscriptWord } from '@motion/shared';
import {
  buildEditPlan,
  makeId,
  mergeSegments,
  segmentWords,
  splitSegment,
  splitToLines,
  updateSegmentText,
} from '@motion/shared';
import { makeProject } from './helpers.js';

function words(text: string, wordDur = 0.4, gapAfterPunct = 0.8): TranscriptWord[] {
  let t = 0;
  return text.split(/\s+/).map((w) => {
    const start = t;
    const end = t + wordDur;
    t = end + (/[.!?]$/.test(w) ? gapAfterPunct : 0.05);
    return { id: makeId('w'), text: w, start, end };
  });
}

describe('סגמנטציית כתוביות', () => {
  it('מפצל לפי סוף משפט והפסקות', () => {
    const ws = words('זה משפט ראשון. וזה משפט שני. וזה השלישי.');
    const segs = segmentWords(ws, { maxWordsPerLine: 4, maxLines: 2 });
    expect(segs.length).toBe(3);
    expect(segs[0].words.map((w) => w.text).join(' ')).toBe('זה משפט ראשון.');
  });

  it('מכבד מגבלת מילים מקסימלית', () => {
    const ws = words('אחת שתיים שלוש ארבע חמש שש שבע שמונה תשע עשר', 0.3, 0);
    const segs = segmentWords(ws, { maxWordsPerLine: 3, maxLines: 1 });
    for (const s of segs) {
      expect(s.words.length).toBeLessThanOrEqual(4); // מרווח חריגה של מילת עזר אחת
    }
    expect(segs.length).toBeGreaterThanOrEqual(3);
  });

  it('לא משאיר מילת עזר בסוף סגמנט כשהיא לא חייבת', () => {
    const ws = words('אני רוצה לדבר על של הדבר הבא עכשיו', 0.3, 0);
    const segs = segmentWords(ws, { maxWordsPerLine: 4, maxLines: 1 });
    for (const s of segs.slice(0, -1)) {
      const last = s.words[s.words.length - 1].text;
      expect(['של', 'את', 'על']).not.toContain(last);
    }
  });

  it('תזמוני הסגמנטים רציפים ותואמים למילים', () => {
    const ws = words('מילה ראשונה מילה שניה מילה שלישית מילה רביעית.');
    const segs = segmentWords(ws, { maxWordsPerLine: 4, maxLines: 2 });
    for (const s of segs) {
      expect(s.start).toBe(s.words[0].start);
      expect(s.end).toBe(s.words[s.words.length - 1].end);
    }
  });
});

describe('עריכת סגמנטים', () => {
  const base = () => segmentWords(words('אחת שתיים שלוש. ארבע חמש שש.'), { maxWordsPerLine: 4, maxLines: 2 });

  it('מיזוג שני סגמנטים', () => {
    const segs = base();
    expect(segs.length).toBe(2);
    const merged = mergeSegments(segs, segs[0].id);
    expect(merged.length).toBe(1);
    expect(merged[0].words.length).toBe(6);
  });

  it('פיצול סגמנט', () => {
    const segs = base();
    const split = splitSegment(segs, segs[0].id, 0);
    expect(split.length).toBe(3);
    expect(split[0].words.length).toBe(1);
    expect(split[1].words.length).toBe(2);
  });

  it('עדכון טקסט שומר תזמונים כשמספר המילים זהה', () => {
    const segs = base();
    const orig = segs[0].words.map((w) => ({ start: w.start, end: w.end }));
    const updated = updateSegmentText(segs, segs[0].id, 'אחד שניים שלושה');
    expect(updated[0].words.map((w) => w.text)).toEqual(['אחד', 'שניים', 'שלושה']);
    updated[0].words.forEach((w, i) => {
      expect(w.start).toBe(orig[i].start);
      expect(w.end).toBe(orig[i].end);
    });
  });
});

describe('splitToLines', () => {
  it('מחלק שורות מאוזנות עד maxLines', () => {
    const ws = 'אחת שתיים שלוש ארבע חמש שש'.split(' ').map((text) => ({ text }));
    const lines = splitToLines(ws, 4, 2);
    expect(lines.length).toBe(2);
    expect(lines[0].length + lines[1].length).toBe(6);
  });
});

describe('buildEditPlan — לא תבנית קבועה', () => {
  it('בונה כתובית לכל סגמנט עם קישור sourceSegmentId', () => {
    const project = makeProject([]);
    project.transcript = {
      provider: 'mock',
      language: 'he',
      approved: true,
      segments: segmentWords(
        words('הסוד הוא לא כוח רצון. שלושה צעדים פשוטים שינו לי את החיים. האם זה מתאים לך?'),
        { maxWordsPerLine: 4, maxLines: 2 },
      ),
    };
    const events = buildEditPlan(project);
    const subs = events.filter((e) => e.type === 'subtitle');
    expect(subs.length).toBe(project.transcript.segments.length);
    for (const s of subs) {
      expect((s as { sourceSegmentId?: string }).sourceSegmentId).toBeTruthy();
    }
  });

  it('אנימציות משתנות לפי תוכן — לא אותה אנימציה לכולן בהכרח ברמה דינמית', () => {
    const project = makeProject([]);
    project.editingLevel = 'dynamic';
    project.transcript = {
      provider: 'mock',
      language: 'he',
      approved: true,
      segments: segmentWords(
        words('רוב האנשים נכשלים כאן. הסוד הוא 5 צעדים פשוטים. למה זה קורה לך? פשוט תתחילו היום. עוד משפט רגיל לגמרי כאן. ומשפט נוסף בלי שום דבר.'),
        { maxWordsPerLine: 5, maxLines: 2 },
      ),
    };
    const subs = buildEditPlan(project).filter((e) => e.type === 'subtitle');
    const animations = new Set(subs.map((s) => (s as { animation: { in: string } }).animation.in));
    expect(animations.size).toBeGreaterThan(1);
  });

  it('משאיר אירועים שאינם כתוביות במקום (אין Regeneration מלא)', () => {
    const project = makeProject([]);
    project.events = [
      {
        id: 'broll_1', type: 'broll', startTime: 2, endTime: 5, layer: 'broll',
        scopeTags: [], source: 'stock', description: 'שקילה על משקל',
      },
    ];
    project.transcript = {
      provider: 'mock', language: 'he', approved: true,
      segments: segmentWords(words('משפט אחד קצר.'), { maxWordsPerLine: 4, maxLines: 2 }),
    };
    const events = buildEditPlan(project);
    expect(events.some((e) => e.id === 'broll_1')).toBe(true);
  });
});
