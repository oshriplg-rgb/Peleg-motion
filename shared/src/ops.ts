/**
 * מנוע פעולות העריכה — הלב של Edit Chat.
 *
 * הזרימה (סעיף 10 במסמך המסירה):
 *   בקשה → EditOperation מובנית → סיכום (summarizeOperation) →
 *   יישום (applyOperation) → אימות (verifyOperation) → רק אז הודעת הצלחה.
 *
 * כל מקורות השינוי (צ׳אט, Properties, גרירה בנגן, טיימליין) עוברים דרך
 * המנוע הזה, כך ש-Undo/Redo והאימות עובדים בצורה אחידה.
 */

import type {
  AnyEvent,
  EventType,
  Project,
  SubtitleEvent,
} from './types.js';
import { isStyledEvent } from './types.js';

// ---------- הגדרת פעולה ----------

export type Scope = 'current' | 'time_range' | 'similar' | 'project';

export interface OpTarget {
  scope: Scope;
  /** סינון לפי סוג אירוע (כשלא נבחר אלמנט ספציפי) */
  type?: EventType;
  /** אלמנט ספציפי (בד״כ הנבחר בעורך) */
  eventId?: string;
  /** נדרש עבור scope=time_range */
  timeRange?: { start: number; end: number };
}

export type OperationKind =
  | 'update_style'
  | 'update_position'
  | 'move_by'
  | 'resize'
  | 'update_text'
  | 'update_timing'
  | 'update_animation'
  | 'set_emphasis'
  | 'delete_events'
  | 'add_event';

export interface EditOperation {
  operation: OperationKind;
  target: OpTarget;
  changes: Record<string, unknown>;
}

// ---------- תוצאות ----------

export interface FieldCheck {
  eventId: string;
  field: string;
  expected: unknown;
  actual: unknown;
  ok: boolean;
}

export interface VerificationReport {
  ok: boolean;
  checks: FieldCheck[];
  /** true אם לפחות אירוע אחד השתנה בפועל בין before ל-after */
  stateChanged: boolean;
}

export interface ApplyResult {
  project: Project;
  affectedIds: string[];
  verification: VerificationReport;
}

export class OpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OpError';
  }
}

// ---------- איתור אירועי מטרה ----------

export function resolveTargets(
  project: Project,
  op: EditOperation,
  selectedId?: string,
): AnyEvent[] {
  const { target } = op;
  const events = project.events;
  const byId = (id?: string) => events.find((e) => e.id === id);

  const typeFilter = (list: AnyEvent[]) =>
    target.type ? list.filter((e) => e.type === target.type) : list;

  switch (target.scope) {
    case 'current': {
      const ev = byId(target.eventId) ?? byId(selectedId);
      if (ev) return [ev];
      // אין אלמנט נבחר — אם צוין סוג, ניפול על הקרוב ביותר? לא. שקיפות עדיפה.
      return [];
    }
    case 'time_range': {
      if (!target.timeRange) return [];
      const { start, end } = target.timeRange;
      return typeFilter(
        events.filter((e) => e.startTime < end && e.endTime > start),
      );
    }
    case 'similar': {
      const ref = byId(target.eventId) ?? byId(selectedId);
      if (!ref) return typeFilter(events);
      const refTags = new Set(ref.scopeTags);
      const sameType = events.filter((e) => e.type === ref.type);
      const tagged = sameType.filter((e) =>
        e.scopeTags.some((t) => refTags.has(t)),
      );
      return tagged.length > 0 ? tagged : sameType;
    }
    case 'project':
      return typeFilter(events);
  }
}

// ---------- יישום ----------

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

const STYLE_FIELDS = new Set([
  'fontFamily', 'fontSize', 'color', 'highlightColor', 'backgroundColor',
  'bold', 'strokeColor', 'strokeWidth',
]);

const ANIMATION_FIELDS = new Set(['in', 'out', 'duration']);

/** מחיל את הפעולה על עותק של הפרויקט. זורק OpError אם הפעולה לא תקפה. */
export function applyOperation(
  project: Project,
  op: EditOperation,
  selectedId?: string,
): ApplyResult {
  const targets = resolveTargets(project, op, selectedId);

  if (op.operation !== 'add_event' && targets.length === 0) {
    throw new OpError('לא נמצאו אלמנטים מתאימים לפעולה — לא בוצע שינוי.');
  }

  const before: Project = project;
  const next: Project = structuredClone(project);
  const targetIds = new Set(targets.map((t) => t.id));
  const affected: AnyEvent[] = next.events.filter((e) => targetIds.has(e.id));
  const expectedChecks: Omit<FieldCheck, 'actual' | 'ok'>[] = [];

  const expect = (eventId: string, field: string, expected: unknown) =>
    expectedChecks.push({ eventId, field, expected });

  switch (op.operation) {
    case 'update_style': {
      for (const ev of affected) {
        if (!isStyledEvent(ev)) {
          throw new OpError(`לאלמנט מסוג ${ev.type} אין מאפייני סגנון.`);
        }
        for (const [k, v] of Object.entries(op.changes)) {
          if (!STYLE_FIELDS.has(k)) {
            throw new OpError(`מאפיין סגנון לא מוכר: ${k}`);
          }
          (ev.style as unknown as Record<string, unknown>)[k] = v;
          expect(ev.id, `style.${k}`, v);
        }
      }
      break;
    }

    case 'update_position': {
      for (const ev of affected) {
        if (!('position' in ev)) {
          throw new OpError(`לאלמנט מסוג ${ev.type} אין מיקום.`);
        }
        const pos = ev.position;
        if (typeof op.changes.x === 'number') {
          pos.x = clamp(op.changes.x, 0, 100);
          expect(ev.id, 'position.x', pos.x);
        }
        if (typeof op.changes.y === 'number') {
          pos.y = clamp(op.changes.y, 0, 100);
          expect(ev.id, 'position.y', pos.y);
        }
      }
      break;
    }

    case 'move_by': {
      const dx = typeof op.changes.dx === 'number' ? op.changes.dx : 0;
      const dy = typeof op.changes.dy === 'number' ? op.changes.dy : 0;
      if (dx === 0 && dy === 0) throw new OpError('לא צוינה כמות הזזה.');
      for (const ev of affected) {
        if (!('position' in ev)) {
          throw new OpError(`לאלמנט מסוג ${ev.type} אין מיקום.`);
        }
        ev.position.x = clamp(ev.position.x + dx, 0, 100);
        ev.position.y = clamp(ev.position.y + dy, 0, 100);
        expect(ev.id, 'position.x', ev.position.x);
        expect(ev.id, 'position.y', ev.position.y);
      }
      break;
    }

    case 'resize': {
      const factor =
        typeof op.changes.factor === 'number' ? op.changes.factor : undefined;
      const delta =
        typeof op.changes.delta === 'number' ? op.changes.delta : undefined;
      if (factor === undefined && delta === undefined) {
        throw new OpError('לא צוין גודל לשינוי.');
      }
      for (const ev of affected) {
        if (isStyledEvent(ev)) {
          const cur = ev.style.fontSize;
          const nextSize = Math.round(
            clamp(factor !== undefined ? cur * factor : cur + (delta ?? 0), 12, 400),
          );
          ev.style.fontSize = nextSize;
          expect(ev.id, 'style.fontSize', nextSize);
        } else if (ev.type === 'zoom') {
          const cur = ev.scale;
          const nextScale =
            Math.round(clamp(factor !== undefined ? cur * factor : cur + (delta ?? 0) / 100, 1, 3) * 100) / 100;
          ev.scale = nextScale;
          expect(ev.id, 'scale', nextScale);
        } else {
          throw new OpError(`לא ניתן לשנות גודל לאלמנט מסוג ${ev.type}.`);
        }
      }
      break;
    }

    case 'update_text': {
      const text = op.changes.text;
      if (typeof text !== 'string' || text.trim() === '') {
        throw new OpError('לא סופק טקסט חדש.');
      }
      if (affected.length > 1) {
        throw new OpError('שינוי טקסט אפשרי רק על אלמנט אחד בכל פעם.');
      }
      const ev = affected[0];
      if (ev.type !== 'subtitle' && ev.type !== 'title') {
        throw new OpError(`לאלמנט מסוג ${ev.type} אין טקסט.`);
      }
      ev.text = text;
      if (ev.type === 'subtitle') {
        // פיזור מחדש של תזמוני מילים באופן ליניארי על פני משך הכתובית
        const words = text.trim().split(/\s+/);
        const dur = ev.endTime - ev.startTime;
        ev.words = words.map((w, i) => ({
          text: w,
          start: ev.startTime + (dur * i) / words.length,
          end: ev.startTime + (dur * (i + 1)) / words.length,
        }));
      }
      expect(ev.id, 'text', text);
      break;
    }

    case 'update_timing': {
      for (const ev of affected) {
        const origStart = ev.startTime;
        const origEnd = ev.endTime;
        let s = typeof op.changes.start === 'number' ? op.changes.start : origStart;
        let e = typeof op.changes.end === 'number' ? op.changes.end : origEnd;
        if (typeof op.changes.startDelta === 'number') s = origStart + op.changes.startDelta;
        if (typeof op.changes.endDelta === 'number') e = origEnd + op.changes.endDelta;
        if (typeof op.changes.shift === 'number') {
          s = origStart + op.changes.shift;
          e = origEnd + op.changes.shift;
        }
        s = Math.max(0, s);
        if (e <= s) throw new OpError('זמן סיום חייב להיות אחרי זמן התחלה.');
        const shiftBy = s - origStart;
        ev.startTime = Math.round(s * 1000) / 1000;
        ev.endTime = Math.round(e * 1000) / 1000;
        if (ev.type === 'subtitle' && shiftBy !== 0) {
          for (const w of ev.words) {
            w.start = Math.round((w.start + shiftBy) * 1000) / 1000;
            w.end = Math.round((w.end + shiftBy) * 1000) / 1000;
          }
        }
        expect(ev.id, 'startTime', ev.startTime);
        expect(ev.id, 'endTime', ev.endTime);
      }
      break;
    }

    case 'update_animation': {
      for (const ev of affected) {
        if (!('animation' in ev)) {
          throw new OpError(`לאלמנט מסוג ${ev.type} אין אנימציה.`);
        }
        for (const [k, v] of Object.entries(op.changes)) {
          if (!ANIMATION_FIELDS.has(k)) {
            throw new OpError(`מאפיין אנימציה לא מוכר: ${k}`);
          }
          (ev.animation as unknown as Record<string, unknown>)[k] = v;
          expect(ev.id, `animation.${k}`, v);
        }
      }
      break;
    }

    case 'set_emphasis': {
      const word = op.changes.word;
      const emphasis = op.changes.emphasis !== false;
      if (typeof word !== 'string' || word.trim() === '') {
        throw new OpError('לא צוינה מילה להדגשה.');
      }
      const needle = word.trim();
      let matched = 0;
      for (const ev of affected) {
        if (ev.type !== 'subtitle') continue;
        for (const w of ev.words) {
          if (stripPunct(w.text) === stripPunct(needle)) {
            w.emphasis = emphasis;
            matched++;
            expect(ev.id, `word:${stripPunct(needle)}.emphasis`, emphasis);
          }
        }
      }
      if (matched === 0) {
        throw new OpError(`המילה "${needle}" לא נמצאה בכתוביות שנבחרו — לא בוצע שינוי.`);
      }
      break;
    }

    case 'delete_events': {
      next.events = next.events.filter((e) => !targetIds.has(e.id));
      for (const id of targetIds) expect(id, '__deleted__', true);
      break;
    }

    case 'add_event': {
      const ev = op.changes.event as AnyEvent | undefined;
      if (!ev || typeof ev !== 'object' || !ev.id || !ev.type) {
        throw new OpError('לא סופק אירוע תקין להוספה.');
      }
      if (next.events.some((e) => e.id === ev.id)) {
        throw new OpError(`אירוע עם מזהה ${ev.id} כבר קיים.`);
      }
      next.events.push(structuredClone(ev));
      next.events.sort((a, b) => a.startTime - b.startTime);
      expect(ev.id, '__exists__', true);
      break;
    }
  }

  const verification = verifyOperation(before, next, expectedChecks);
  if (!verification.ok || !verification.stateChanged) {
    // הגנה מפני "הצלחה מזויפת": אם ה-State לא השתנה בפועל — זו שגיאה, לא הצלחה.
    throw new OpError(
      verification.stateChanged
        ? 'האימות נכשל — השינוי לא הוחל כמצופה.'
        : 'הפעולה לא שינתה דבר (ייתכן שהערך המבוקש כבר קיים).',
    );
  }

  return {
    project: next,
    affectedIds: [...targetIds].concat(
      op.operation === 'add_event' ? [(op.changes.event as AnyEvent).id] : [],
    ),
    verification,
  };
}

function stripPunct(s: string): string {
  return s.replace(/[.,!?؛;:״"'()\-–—]/g, '').trim();
}

// ---------- אימות ----------

function getPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const part of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/**
 * בודק שכל שינוי מבוקש אכן קיים ב-State החדש, ושמשהו באמת השתנה.
 * רץ על ה-State עצמו — לא על מה שהפעולה "טוענת" שעשתה.
 */
export function verifyOperation(
  before: Project,
  after: Project,
  expected: Omit<FieldCheck, 'actual' | 'ok'>[],
): VerificationReport {
  const checks: FieldCheck[] = expected.map((exp) => {
    const ev = after.events.find((e) => e.id === exp.eventId);
    let actual: unknown;
    if (exp.field === '__deleted__') {
      actual = ev === undefined;
    } else if (exp.field === '__exists__') {
      actual = ev !== undefined;
    } else if (exp.field.startsWith('word:')) {
      const [, rest] = exp.field.split('word:');
      const [wordText] = rest.split('.');
      const sub = ev as SubtitleEvent | undefined;
      const w = sub?.words?.find((x) => stripPunct(x.text) === wordText);
      actual = w?.emphasis ?? false;
    } else {
      actual = getPath(ev, exp.field);
    }
    return { ...exp, actual, ok: deepEqual(actual, exp.expected) };
  });

  const stateChanged = JSON.stringify(before.events) !== JSON.stringify(after.events);

  return {
    ok: checks.length > 0 && checks.every((c) => c.ok),
    checks,
    stateChanged,
  };
}

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ---------- סיכום לפני יישום ----------

const TYPE_NAMES_HE: Record<string, string> = {
  subtitle: 'כתוביות',
  title: 'כותרות',
  keyword: 'מילות מפתח',
  zoom: 'זומים',
  broll: 'B-roll',
  icon: 'אייקונים',
  counter: 'קאונטרים',
  shape: 'צורות',
  transition: 'מעברים',
  sound: 'סאונד',
  music: 'מוזיקה',
};

const OPERATION_NAMES_HE: Record<OperationKind, string> = {
  update_style: 'שינוי סגנון',
  update_position: 'שינוי מיקום',
  move_by: 'הזזה',
  resize: 'שינוי גודל',
  update_text: 'שינוי טקסט',
  update_timing: 'שינוי תזמון',
  update_animation: 'שינוי אנימציה',
  set_emphasis: 'הדגשת מילה',
  delete_events: 'מחיקה',
  add_event: 'הוספת אלמנט',
};

function fmtTime(t: number): string {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export interface OperationSummary {
  text: string;
  affectedCount: number;
  affectedIds: string[];
  isGlobal: boolean;
  timeRange: { start: number; end: number } | null;
}

/** מייצר סיכום בעברית של מה שעומד להשתנות — מוצג למשתמש לפני האישור. */
export function summarizeOperation(
  project: Project,
  op: EditOperation,
  selectedId?: string,
): OperationSummary {
  const targets = resolveTargets(project, op, selectedId);
  const count = targets.length;
  const isGlobal = op.target.scope === 'project' || op.target.scope === 'similar';

  let timeRange: { start: number; end: number } | null = null;
  if (count > 0) {
    timeRange = {
      start: Math.min(...targets.map((t) => t.startTime)),
      end: Math.max(...targets.map((t) => t.endTime)),
    };
  }

  const opName = OPERATION_NAMES_HE[op.operation];
  const types = [...new Set(targets.map((t) => t.type))];
  const typeText =
    types.length === 1
      ? TYPE_NAMES_HE[types[0]] ?? types[0]
      : 'אלמנטים';

  const changesDesc = describeChanges(op);

  let text: string;
  if (op.operation === 'add_event') {
    text = `יתווסף אלמנט חדש לפרויקט${changesDesc ? ` (${changesDesc})` : ''}.`;
  } else if (count === 0) {
    text = 'לא נמצאו אלמנטים מתאימים — הפעולה לא תבוצע.';
  } else {
    const scopeText =
      op.target.scope === 'current'
        ? 'האלמנט הנבחר בלבד'
        : op.target.scope === 'time_range'
          ? `טווח הזמן ${fmtTime(op.target.timeRange?.start ?? 0)}–${fmtTime(op.target.timeRange?.end ?? 0)}`
          : op.target.scope === 'similar'
            ? 'כל האירועים הדומים'
            : 'כל הפרויקט';
    text =
      `${opName}${changesDesc ? ` — ${changesDesc}` : ''}. ` +
      `יושפעו ${count === 1 ? `אלמנט אחד (${typeText})` : `${count} ${typeText}`}` +
      (timeRange ? ` בין ${fmtTime(timeRange.start)} ל-${fmtTime(timeRange.end)}` : '') +
      `. היקף: ${scopeText} (${isGlobal ? 'שינוי גלובלי' : 'שינוי מקומי'}).`;
  }

  return {
    text,
    affectedCount: count,
    affectedIds: targets.map((t) => t.id),
    isGlobal,
    timeRange,
  };
}

function describeChanges(op: EditOperation): string {
  const c = op.changes;
  const parts: string[] = [];
  if (typeof c.color === 'string') parts.push(`צבע ${c.color}`);
  if (typeof c.highlightColor === 'string') parts.push(`צבע הדגשה ${c.highlightColor}`);
  if (typeof c.fontSize === 'number') parts.push(`גודל גופן ${c.fontSize}`);
  if (typeof c.fontFamily === 'string') parts.push(`גופן ${c.fontFamily}`);
  if (typeof c.backgroundColor === 'string') parts.push(`רקע ${c.backgroundColor}`);
  if (typeof c.factor === 'number') parts.push(c.factor > 1 ? `הגדלה פי ${c.factor}` : `הקטנה פי ${c.factor}`);
  if (typeof c.delta === 'number') parts.push(c.delta > 0 ? `הגדלה ב-${c.delta}` : `הקטנה ב-${Math.abs(c.delta as number)}`);
  if (typeof c.dx === 'number' && c.dx !== 0) parts.push(c.dx > 0 ? 'שמאלה' : 'ימינה');
  if (typeof c.dy === 'number' && c.dy !== 0) parts.push((c.dy as number) > 0 ? 'למטה' : 'למעלה');
  if (typeof c.in === 'string') parts.push(`אנימציית כניסה "${c.in}"`);
  if (typeof c.out === 'string') parts.push(`אנימציית יציאה "${c.out}"`);
  if (typeof c.word === 'string') parts.push(`המילה "${c.word}"`);
  if (typeof c.text === 'string') parts.push(`טקסט חדש: "${c.text}"`);
  if (typeof c.shift === 'number') parts.push(`הזזת תזמון ב-${c.shift} שניות`);
  return parts.join(', ');
}
