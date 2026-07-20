/**
 * מנתח פקודות מבוסס-חוקים לעברית (ואנגלית בסיסית).
 *
 * זהו fallback דטרמיניסטי: כשמוגדר ANTHROPIC_API_KEY, פקודות שלא זוהו כאן
 * עוברות ל-LLM (ראו llm.ts). בכל מקרה — הפלט הוא תמיד EditOperation מובנית
 * שמוחלת על ה-State, לעולם לא "תשובת טקסט" בלבד.
 */

import type { EditOperation, EventType, Scope } from '@motion/shared';

const COLORS: Record<string, string> = {
  'אדום': '#E53935', 'כחול': '#2F80ED', 'ירוק': '#43A047', 'צהוב': '#FDD835',
  'כתום': '#FB8C00', 'סגול': '#8E24AA', 'ורוד': '#EC407A', 'לבן': '#FFFFFF',
  'שחור': '#000000', 'תכלת': '#4FC3F7', 'זהב': '#FFD84D', 'אפור': '#9E9E9E',
  'טורקיז': '#26C6DA',
  red: '#E53935', blue: '#2F80ED', green: '#43A047', yellow: '#FDD835',
  orange: '#FB8C00', purple: '#8E24AA', pink: '#EC407A', white: '#FFFFFF',
  black: '#000000', gold: '#FFD84D', gray: '#9E9E9E',
};

const ANIMATIONS_IN: Record<string, string> = {
  'פופ': 'word-pop', 'קופצת': 'word-pop', 'קפיצה': 'word-pop', 'pop': 'word-pop',
  'קריוקי': 'karaoke', 'karaoke': 'karaoke',
  'דהייה': 'fade', 'עמעום': 'fade', 'fade': 'fade',
  'החלקה': 'slide-up', 'סלייד': 'slide-up', 'slide': 'slide-up',
  'בלי': 'none', 'ללא': 'none', 'none': 'none',
};

export interface ParseContext {
  selectedId?: string;
  selectedType?: EventType;
  /** ה-Scope שנבחר ב-UI (ברירת מחדל אם הטקסט לא מציין אחרת) */
  uiScope: Scope;
  timeRange?: { start: number; end: number };
  currentTime?: number;
}

/** זיהוי Scope מתוך הטקסט — גובר על בחירת ה-UI אם מפורש */
function detectScope(msg: string, ctx: ParseContext): { scope: Scope; type?: EventType } {
  // "דומים/דומות" נבדק לפני "כל הכתוביות" כדי ש"כל הכתוביות הדומות" יהיה similar.
  // הדפוס דורש גבול מילה כדי ש"אדום" לא ייתפס בטעות.
  if (/(^|\s)(ה?דומים|ה?דומות|ה?דומה)($|\s|[.,!?])|מהסוג הזה|כאלה/.test(msg)) {
    return { scope: 'similar', type: typeHint(msg) ?? ctx.selectedType };
  }
  if (/בכל הפרויקט|לכל הפרויקט|בכל הסרטון|לכל הסרטון/.test(msg)) {
    return { scope: 'project', type: typeHint(msg) ?? ctx.selectedType };
  }
  if (/כל הכתוביות|לכל הכתוביות|של כל הכתוביות/.test(msg)) {
    return { scope: 'project', type: 'subtitle' };
  }
  if (/כל הכותרות/.test(msg)) return { scope: 'project', type: 'title' };
  if (/כל הזומים|כל הזום/.test(msg)) return { scope: 'project', type: 'zoom' };
  if (/בטווח|במקטע המסומן|בקטע המסומן/.test(msg) && ctx.timeRange) {
    return { scope: 'time_range', type: typeHint(msg) ?? ctx.selectedType };
  }
  return { scope: ctx.uiScope, type: typeHint(msg) };
}

function typeHint(msg: string): EventType | undefined {
  if (/כתובית|כתוביות|subtitle/.test(msg)) return 'subtitle';
  if (/כותרת|title/.test(msg)) return 'title';
  if (/זום|zoom/.test(msg)) return 'zoom';
  if (/רול|broll|b-roll/i.test(msg)) return 'broll';
  return undefined;
}

function buildTarget(msg: string, ctx: ParseContext) {
  const { scope, type } = detectScope(msg, ctx);
  return {
    scope,
    type,
    eventId: scope === 'current' || scope === 'similar' ? ctx.selectedId : undefined,
    timeRange: scope === 'time_range' ? ctx.timeRange : undefined,
  };
}

export function parseCommand(
  message: string,
  ctx: ParseContext,
): EditOperation | null {
  const msg = message.trim();
  const target = buildTarget(msg, ctx);

  // --- מחיקה ---
  if (/^(תמחק|מחק|תסיר|הסר|תעיף|delete|remove)/.test(msg)) {
    return { operation: 'delete_events', target, changes: {} };
  }

  // --- הדגשת מילה: "תדגיש את המילה X" / "תגדיל רק את המילה X" ---
  const emphasisMatch = msg.match(
    /(?:תדגיש|הדגש|תבליט|highlight)\s+(?:את\s+)?(?:המילה\s+)?["״']?([^"״']+?)["״']?\s*$/,
  );
  if (emphasisMatch) {
    return {
      operation: 'set_emphasis',
      target,
      changes: { word: emphasisMatch[1].trim(), emphasis: true },
    };
  }
  const unEmphasisMatch = msg.match(
    /(?:תבטל|בטל)\s+(?:את\s+)?ההדגשה\s+(?:של|על)\s+(?:המילה\s+)?["״']?([^"״']+?)["״']?\s*$/,
  );
  if (unEmphasisMatch) {
    return {
      operation: 'set_emphasis',
      target,
      changes: { word: unEmphasisMatch[1].trim(), emphasis: false },
    };
  }

  // --- צבע: "תשנה את הצבע לכחול" / "תצבע באדום" / "צבע הדגשה צהוב" ---
  const colorWord = Object.keys(COLORS).find((c) =>
    new RegExp(`(?:^|\\s|ל|ב)${c}(?:\\s|$|\\.)`).test(msg),
  );
  const hexMatch = msg.match(/#[0-9a-fA-F]{3,8}\b/);
  const colorValue = hexMatch?.[0] ?? (colorWord ? COLORS[colorWord] : undefined);
  if (colorValue && /צבע|תצבע|color/.test(msg)) {
    const isHighlight = /הדגשה|highlight/.test(msg);
    const isBackground = /רקע|background/.test(msg);
    const field = isHighlight ? 'highlightColor' : isBackground ? 'backgroundColor' : 'color';
    return { operation: 'update_style', target, changes: { [field]: colorValue } };
  }

  // --- גופן: "תחליף גופן ל-Rubik" ---
  const fontMatch = msg.match(/(?:גופן|פונט|font)\s*(?:ל[-:]?\s*)?([A-Za-z][A-Za-z ]+)/);
  if (fontMatch) {
    return {
      operation: 'update_style',
      target,
      changes: { fontFamily: fontMatch[1].trim() },
    };
  }

  // --- גודל: "תגדיל" / "תקטין" / "גודל 80" ---
  const sizeAbs = msg.match(/גודל\s*(?:גופן\s*)?(?:ל[-:]?\s*)?(\d{2,3})/);
  if (sizeAbs) {
    return {
      operation: 'update_style',
      target,
      changes: { fontSize: Number(sizeAbs[1]) },
    };
  }
  if (/תגדיל|הגדל|bigger|larger/.test(msg)) {
    const strong = /הרבה|מאוד|משמעותית/.test(msg);
    return { operation: 'resize', target, changes: { factor: strong ? 1.5 : 1.2 } };
  }
  if (/תקטין|הקטן|smaller/.test(msg)) {
    const strong = /הרבה|מאוד|משמעותית/.test(msg);
    return { operation: 'resize', target, changes: { factor: strong ? 0.65 : 0.85 } };
  }

  // --- מיקום: "תזיז למעלה/למטה/ימינה/שמאלה [קצת/הרבה]" / "תעביר למרכז" ---
  if (/תזיז|הזז|תעביר|העבר|move/.test(msg) || /למעלה|למטה|ימינה|שמאלה/.test(msg)) {
    if (/למרכז|לאמצע|center/.test(msg)) {
      return { operation: 'update_position', target, changes: { x: 50, y: 50 } };
    }
    const amount = /קצת|מעט|טיפה/.test(msg) ? 5 : /הרבה|מאוד/.test(msg) ? 20 : 10;
    let dx = 0;
    let dy = 0;
    if (/למעלה|up/.test(msg)) dy = -amount;
    if (/למטה|down/.test(msg)) dy = amount;
    if (/שמאלה|left/.test(msg)) dx = -amount;
    if (/ימינה|right/.test(msg)) dx = amount;
    if (dx !== 0 || dy !== 0) {
      return { operation: 'move_by', target, changes: { dx, dy } };
    }
  }

  // --- אנימציה: "תחליף אנימציה לפופ" / "בלי אנימציית כניסה" ---
  if (/אנימצי|animation/.test(msg)) {
    const isOut = /יציאה|out/.test(msg);
    const animWord = Object.keys(ANIMATIONS_IN).find((a) => msg.includes(a));
    if (animWord) {
      const val = ANIMATIONS_IN[animWord];
      return {
        operation: 'update_animation',
        target,
        changes: isOut ? { out: val === 'word-pop' ? 'fade' : val } : { in: val },
      };
    }
  }

  // --- טקסט: 'תשנה את הטקסט ל"..."' ---
  const textMatch = msg.match(
    /(?:תשנה|שנה|תחליף|החלף)\s+(?:את\s+)?הטקסט\s+ל\s*[-:]?\s*["״']?(.+?)["״']?\s*$/,
  );
  if (textMatch) {
    return {
      operation: 'update_text',
      target: { ...target, scope: 'current', eventId: ctx.selectedId },
      changes: { text: textMatch[1].trim() },
    };
  }

  // --- תזמון: "תזיז את התזמון חצי שניה קדימה" / "תאריך בשניה" ---
  const timingShift = msg.match(/(?:תזמון|טיימינג|timing).*?(חצי|רבע|\d+(?:\.\d+)?)\s*שני/);
  if (timingShift) {
    const raw = timingShift[1];
    const amount = raw === 'חצי' ? 0.5 : raw === 'רבע' ? 0.25 : Number(raw);
    const dir = /אחורה|מוקדם/.test(msg) ? -1 : 1;
    return { operation: 'update_timing', target, changes: { shift: amount * dir } };
  }
  const extend = msg.match(/(?:תאריך|האריך)\s+(?:ב)?(חצי|\d+(?:\.\d+)?)\s*שני/);
  if (extend) {
    const amount = extend[1] === 'חצי' ? 0.5 : Number(extend[1]);
    return { operation: 'update_timing', target, changes: { endDelta: amount } };
  }

  // --- זום: "תוריד את הזום" / "תחזק את הזום" ---
  if (/זום|zoom/.test(msg)) {
    if (/תוריד|הורד|תחליש|פחות/.test(msg)) {
      return {
        operation: 'resize',
        target: { ...target, type: 'zoom' },
        changes: { factor: 0.92 },
      };
    }
    if (/תחזק|תגביר|יותר/.test(msg)) {
      return {
        operation: 'resize',
        target: { ...target, type: 'zoom' },
        changes: { factor: 1.1 },
      };
    }
  }

  return null;
}
