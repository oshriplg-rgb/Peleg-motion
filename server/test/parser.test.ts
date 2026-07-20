import { describe, expect, it } from 'vitest';
import { parseCommand, type ParseContext } from '../src/chat/ruleParser.js';

const ctx: ParseContext = { selectedId: 'sub_1', selectedType: 'subtitle', uiScope: 'current' };

describe('מנתח פקודות עברית', () => {
  it('שינוי צבע לכחול', () => {
    const op = parseCommand('תשנה את הצבע לכחול', ctx);
    expect(op).toMatchObject({
      operation: 'update_style',
      changes: { color: '#2F80ED' },
      target: { scope: 'current', eventId: 'sub_1' },
    });
  });

  it('צבע לכל הכתוביות → scope=project + type=subtitle', () => {
    const op = parseCommand('תחליף את הצבע של כל הכתוביות לצהוב', ctx);
    expect(op).toMatchObject({
      operation: 'update_style',
      changes: { color: '#FDD835' },
      target: { scope: 'project', type: 'subtitle' },
    });
  });

  it('צבע הדגשה', () => {
    const op = parseCommand('תשנה את צבע ההדגשה לזהב', ctx);
    expect(op).toMatchObject({
      operation: 'update_style',
      changes: { highlightColor: '#FFD84D' },
    });
  });

  it('hex מפורש', () => {
    const op = parseCommand('צבע #ff00aa', ctx);
    expect(op).toMatchObject({ operation: 'update_style', changes: { color: '#ff00aa' } });
  });

  it('הזזה למעלה', () => {
    const op = parseCommand('תזיז את הכותרת למעלה', ctx);
    expect(op).toMatchObject({
      operation: 'move_by',
      changes: { dx: 0, dy: -10 },
      target: { type: 'title' },
    });
  });

  it('הזזה קטנה שמאלה', () => {
    const op = parseCommand('תזיז קצת שמאלה', ctx);
    expect(op).toMatchObject({ operation: 'move_by', changes: { dx: -5, dy: 0 } });
  });

  it('הגדלה', () => {
    const op = parseCommand('תגדיל את הכתובית', ctx);
    expect(op).toMatchObject({ operation: 'resize', changes: { factor: 1.2 } });
  });

  it('הקטנה משמעותית', () => {
    const op = parseCommand('תקטין מאוד', ctx);
    expect(op).toMatchObject({ operation: 'resize', changes: { factor: 0.65 } });
  });

  it('גודל גופן מוחלט', () => {
    const op = parseCommand('תשנה גודל גופן ל-80', ctx);
    expect(op).toMatchObject({ operation: 'update_style', changes: { fontSize: 80 } });
  });

  it('הדגשת מילה', () => {
    const op = parseCommand('תדגיש את המילה "כסף"', ctx);
    expect(op).toMatchObject({
      operation: 'set_emphasis',
      changes: { word: 'כסף', emphasis: true },
    });
  });

  it('מחיקה', () => {
    const op = parseCommand('תמחק את הכתובית הזאת', ctx);
    expect(op).toMatchObject({ operation: 'delete_events' });
  });

  it('אנימציית כניסה פופ', () => {
    const op = parseCommand('תחליף את האנימציה לפופ', ctx);
    expect(op).toMatchObject({ operation: 'update_animation', changes: { in: 'word-pop' } });
  });

  it('ביטול אנימציה', () => {
    const op = parseCommand('בלי אנימציה בכלל', ctx);
    expect(op).toMatchObject({ operation: 'update_animation', changes: { in: 'none' } });
  });

  it('שינוי טקסט', () => {
    const op = parseCommand('תשנה את הטקסט ל"שלום עולם"', ctx);
    expect(op).toMatchObject({
      operation: 'update_text',
      changes: { text: 'שלום עולם' },
      target: { scope: 'current' },
    });
  });

  it('הזזת תזמון חצי שניה קדימה', () => {
    const op = parseCommand('תזיז את התזמון חצי שניה קדימה', ctx);
    expect(op).toMatchObject({ operation: 'update_timing', changes: { shift: 0.5 } });
  });

  it('הורדת זום', () => {
    const op = parseCommand('תוריד את הזום במקטע הנוכחי', ctx);
    expect(op).toMatchObject({
      operation: 'resize',
      target: { type: 'zoom' },
      changes: { factor: 0.92 },
    });
  });

  it('scope דומים', () => {
    const op = parseCommand('תצבע באדום את כל הכתוביות הדומות', ctx);
    expect(op?.target.scope).toBe('similar');
  });

  it('פקודה לא מובנת מחזירה null (ולא פעולה שרירותית)', () => {
    expect(parseCommand('מה דעתך על הסרטון?', ctx)).toBeNull();
    expect(parseCommand('ספר לי בדיחה', ctx)).toBeNull();
  });
});
