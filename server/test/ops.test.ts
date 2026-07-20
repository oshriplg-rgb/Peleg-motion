/**
 * טסט הרגרסיה המרכזי (סעיף 19 במסמך המסירה):
 * אחרי כל פקודת עריכה — בדיקה פרוגרמטית שה-Project State השתנה בפועל
 * בהתאם לבקשה, ושאי אפשר לקבל "הצלחה מזויפת".
 */

import { describe, expect, it } from 'vitest';
import type { SubtitleEvent, ZoomEvent } from '@motion/shared';
import { OpError, applyOperation, summarizeOperation } from '@motion/shared';
import { makeProject, makeSubtitle, makeZoom } from './helpers.js';

describe('applyOperation — כל פעולה משנה State בפועל ומאומתת', () => {
  it('update_style משנה צבע ומאומת מול ה-State החדש', () => {
    const sub = makeSubtitle();
    const project = makeProject([sub]);
    const { project: next, verification } = applyOperation(
      project,
      { operation: 'update_style', target: { scope: 'current', eventId: sub.id }, changes: { color: '#2F80ED' } },
    );
    expect(verification.ok).toBe(true);
    expect(verification.stateChanged).toBe(true);
    const updated = next.events.find((e) => e.id === sub.id) as SubtitleEvent;
    expect(updated.style.color).toBe('#2F80ED');
    // המקור לא השתנה (immutability)
    expect((project.events[0] as SubtitleEvent).style.color).not.toBe('#2F80ED');
  });

  it('update_style בהיקף project משנה את כל הכתוביות', () => {
    const subs = [makeSubtitle(), makeSubtitle({ startTime: 4, endTime: 6 }), makeSubtitle({ startTime: 7, endTime: 9 })];
    const project = makeProject(subs);
    const { project: next, affectedIds } = applyOperation(project, {
      operation: 'update_style',
      target: { scope: 'project', type: 'subtitle' },
      changes: { color: '#E53935' },
    });
    expect(affectedIds).toHaveLength(3);
    for (const e of next.events) {
      expect((e as SubtitleEvent).style.color).toBe('#E53935');
    }
  });

  it('move_by מזיז מיקום עם clamp לגבולות הפריים', () => {
    const sub = makeSubtitle({ position: { x: 50, y: 95 } });
    const project = makeProject([sub]);
    const { project: next } = applyOperation(project, {
      operation: 'move_by',
      target: { scope: 'current', eventId: sub.id },
      changes: { dx: 0, dy: 10 },
    });
    expect((next.events[0] as SubtitleEvent).position.y).toBe(100);
  });

  it('resize על כתובית משנה fontSize ועל זום משנה scale', () => {
    const sub = makeSubtitle();
    const zoom = makeZoom({ scale: 1.2 });
    const project = makeProject([sub, zoom]);

    const r1 = applyOperation(project, {
      operation: 'resize',
      target: { scope: 'current', eventId: sub.id },
      changes: { factor: 1.5 },
    });
    expect((r1.project.events.find((e) => e.id === sub.id) as SubtitleEvent).style.fontSize).toBe(96);

    const r2 = applyOperation(project, {
      operation: 'resize',
      target: { scope: 'current', eventId: zoom.id },
      changes: { factor: 0.9 },
    });
    expect((r2.project.events.find((e) => e.id === zoom.id) as ZoomEvent).scale).toBe(1.08);
  });

  it('update_text מעדכן טקסט ומפזר תזמוני מילים מחדש', () => {
    const sub = makeSubtitle({ startTime: 2, endTime: 4 });
    const project = makeProject([sub]);
    const { project: next } = applyOperation(project, {
      operation: 'update_text',
      target: { scope: 'current', eventId: sub.id },
      changes: { text: 'טקסט חדש לגמרי' },
    });
    const updated = next.events[0] as SubtitleEvent;
    expect(updated.text).toBe('טקסט חדש לגמרי');
    expect(updated.words).toHaveLength(3);
    expect(updated.words[0].start).toBe(2);
    expect(updated.words[2].end).toBe(4);
  });

  it('update_timing עם shift מזיז אירוע ומילים יחד', () => {
    const sub = makeSubtitle({ startTime: 2, endTime: 4 });
    const project = makeProject([sub]);
    const { project: next } = applyOperation(project, {
      operation: 'update_timing',
      target: { scope: 'current', eventId: sub.id },
      changes: { shift: 0.5 },
    });
    const updated = next.events[0] as SubtitleEvent;
    expect(updated.startTime).toBe(2.5);
    expect(updated.endTime).toBe(4.5);
    expect(updated.words[0].start).toBeCloseTo(2.5, 2);
  });

  it('set_emphasis מדגיש מילה קיימת ונכשל על מילה שלא קיימת', () => {
    const sub = makeSubtitle({ text: 'הסוד הוא שיטה' });
    const project = makeProject([sub]);
    const { project: next } = applyOperation(project, {
      operation: 'set_emphasis',
      target: { scope: 'current', eventId: sub.id },
      changes: { word: 'שיטה' },
    });
    const w = (next.events[0] as SubtitleEvent).words.find((x) => x.text === 'שיטה');
    expect(w?.emphasis).toBe(true);

    expect(() =>
      applyOperation(project, {
        operation: 'set_emphasis',
        target: { scope: 'current', eventId: sub.id },
        changes: { word: 'לאקיימת' },
      }),
    ).toThrow(OpError);
  });

  it('delete_events מוחק ומאומת', () => {
    const sub = makeSubtitle();
    const project = makeProject([sub]);
    const { project: next, verification } = applyOperation(project, {
      operation: 'delete_events',
      target: { scope: 'current', eventId: sub.id },
      changes: {},
    });
    expect(next.events).toHaveLength(0);
    expect(verification.ok).toBe(true);
  });

  it('update_animation משנה אנימציית כניסה', () => {
    const sub = makeSubtitle();
    const project = makeProject([sub]);
    const { project: next } = applyOperation(project, {
      operation: 'update_animation',
      target: { scope: 'current', eventId: sub.id },
      changes: { in: 'karaoke' },
    });
    expect((next.events[0] as SubtitleEvent).animation.in).toBe('karaoke');
  });

  it('scope=similar תופס אירועים עם scopeTag משותף', () => {
    const a = makeSubtitle({ scopeTags: ['main-subtitle', 'question'] });
    const b = makeSubtitle({ startTime: 5, endTime: 7, scopeTags: ['main-subtitle', 'question'] });
    const c = makeSubtitle({ startTime: 9, endTime: 11, scopeTags: ['main-subtitle'] });
    const project = makeProject([a, b, c]);
    const { affectedIds } = applyOperation(
      project,
      { operation: 'update_style', target: { scope: 'similar' }, changes: { color: '#FDD835' } },
      a.id,
    );
    // similar לפי תג משותף — a ו-b (question) וגם c (main-subtitle משותף)
    expect(affectedIds.length).toBeGreaterThanOrEqual(2);
    expect(affectedIds).toContain(a.id);
    expect(affectedIds).toContain(b.id);
  });

  it('scope=time_range תופס רק אירועים חופפים לטווח', () => {
    const a = makeSubtitle({ startTime: 1, endTime: 3 });
    const b = makeSubtitle({ startTime: 10, endTime: 12 });
    const project = makeProject([a, b]);
    const { affectedIds } = applyOperation(project, {
      operation: 'update_style',
      target: { scope: 'time_range', timeRange: { start: 0, end: 5 } },
      changes: { color: '#43A047' },
    });
    expect(affectedIds).toEqual([a.id]);
  });
});

describe('הגנה מפני הצלחה מזויפת', () => {
  it('פעולה בלי אלמנטים מתאימים זורקת שגיאה — לא מחזירה הצלחה', () => {
    const project = makeProject([]);
    expect(() =>
      applyOperation(project, {
        operation: 'update_style',
        target: { scope: 'project', type: 'subtitle' },
        changes: { color: '#2F80ED' },
      }),
    ).toThrow(/לא נמצאו אלמנטים/);
  });

  it('פעולה שלא משנה דבר (ערך זהה) זורקת שגיאה — לא מחזירה הצלחה', () => {
    const sub = makeSubtitle({ style: { ...makeSubtitle().style, color: '#2F80ED' } });
    const project = makeProject([sub]);
    expect(() =>
      applyOperation(project, {
        operation: 'update_style',
        target: { scope: 'current', eventId: sub.id },
        changes: { color: '#2F80ED' },
      }),
    ).toThrow(/לא שינתה/);
  });

  it('מאפיין לא מוכר נדחה', () => {
    const sub = makeSubtitle();
    const project = makeProject([sub]);
    expect(() =>
      applyOperation(project, {
        operation: 'update_style',
        target: { scope: 'current', eventId: sub.id },
        changes: { notAField: 'x' },
      }),
    ).toThrow(OpError);
  });
});

describe('summarizeOperation — סיכום לפני יישום', () => {
  it('מדווח כמה אירועים יושפעו, טווח זמן, ומקומי/גלובלי', () => {
    const subs = [makeSubtitle({ startTime: 1, endTime: 3 }), makeSubtitle({ startTime: 5, endTime: 8 })];
    const project = makeProject(subs);
    const summary = summarizeOperation(project, {
      operation: 'update_style',
      target: { scope: 'project', type: 'subtitle' },
      changes: { color: '#2F80ED' },
    });
    expect(summary.affectedCount).toBe(2);
    expect(summary.isGlobal).toBe(true);
    expect(summary.timeRange).toEqual({ start: 1, end: 8 });
    expect(summary.text).toContain('2');
    expect(summary.text).toContain('גלובלי');
  });

  it('מדווח 0 מטרות בלי לזרוק — כדי שהצ׳אט יסביר למשתמש', () => {
    const project = makeProject([]);
    const summary = summarizeOperation(project, {
      operation: 'delete_events',
      target: { scope: 'project', type: 'broll' },
      changes: {},
    });
    expect(summary.affectedCount).toBe(0);
    expect(summary.text).toContain('לא נמצאו');
  });
});
