/**
 * הבנת שפה חופשית דרך Claude — משמש כשהמנתח מבוסס-החוקים לא זיהה את הפקודה.
 * הפלט מאולץ לסכמת EditOperation (structured outputs), כך שגם כאן אין
 * "תשובת צ׳אט" — יש רק פעולת עריכה מובנית שתוחל ותאומת מול ה-State.
 * פעיל רק כשמוגדר ANTHROPIC_API_KEY.
 */

import Anthropic from '@anthropic-ai/sdk';
import type { AnyEvent, EditOperation, Project } from '@motion/shared';
import type { ParseContext } from './ruleParser.js';

export function llmAvailable(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

const OPERATION_SCHEMA = {
  type: 'object',
  properties: {
    understood: { type: 'boolean' },
    operation: {
      type: 'string',
      enum: [
        'update_style', 'update_position', 'move_by', 'resize', 'update_text',
        'update_timing', 'update_animation', 'set_emphasis', 'delete_events',
      ],
    },
    target: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['current', 'time_range', 'similar', 'project'] },
        type: {
          type: 'string',
          enum: ['subtitle', 'title', 'keyword', 'zoom', 'broll', 'icon', 'counter', 'shape', 'transition', 'sound', 'music', 'any'],
        },
        eventId: { type: 'string' },
      },
      required: ['scope'],
      additionalProperties: false,
    },
    changes: {
      type: 'object',
      properties: {
        color: { type: 'string' },
        highlightColor: { type: 'string' },
        backgroundColor: { type: 'string' },
        fontFamily: { type: 'string' },
        fontSize: { type: 'number' },
        bold: { type: 'boolean' },
        x: { type: 'number' },
        y: { type: 'number' },
        dx: { type: 'number' },
        dy: { type: 'number' },
        factor: { type: 'number' },
        delta: { type: 'number' },
        text: { type: 'string' },
        shift: { type: 'number' },
        startDelta: { type: 'number' },
        endDelta: { type: 'number' },
        in: { type: 'string', enum: ['word-pop', 'fade', 'slide-up', 'karaoke', 'none'] },
        out: { type: 'string', enum: ['fade', 'slide-down', 'none'] },
        word: { type: 'string' },
        emphasis: { type: 'boolean' },
      },
      additionalProperties: false,
    },
    clarification: { type: 'string' },
  },
  required: ['understood'],
  additionalProperties: false,
} as const;

function eventBrief(e: AnyEvent): Record<string, unknown> {
  const base = {
    id: e.id,
    type: e.type,
    start: e.startTime,
    end: e.endTime,
    tags: e.scopeTags,
  };
  if (e.type === 'subtitle' || e.type === 'title') {
    return { ...base, text: e.text, color: e.style.color, fontSize: e.style.fontSize };
  }
  if (e.type === 'zoom') return { ...base, scale: e.scale };
  return base;
}

export interface LlmParseResult {
  op: EditOperation | null;
  clarification?: string;
}

export async function llmParseCommand(
  message: string,
  project: Project,
  ctx: ParseContext,
): Promise<LlmParseResult> {
  const client = new Anthropic();

  const contextDesc = {
    selectedEventId: ctx.selectedId ?? null,
    currentTime: ctx.currentTime ?? null,
    uiScope: ctx.uiScope,
    events: project.events.slice(0, 120).map(eventBrief),
  };

  // ה-SDK המותקן טרם מכיר את output_config בטיפוסים — ה-API עצמו תומך בו,
  // לכן ההרכבה עוברת דרך cast מפורש.
  const response = await client.messages.create({
    model: 'claude-opus-4-8',
    max_tokens: 2000,
    system:
      'אתה מנוע NLU של עורך וידאו. המשתמש כותב פקודת עריכה בעברית או באנגלית. ' +
      'תפקידך היחיד: לתרגם את הפקודה לפעולת עריכה מובנית על אירועי הפרויקט. ' +
      'אם הפקודה ברורה — החזר understood=true עם operation/target/changes. ' +
      'אם היא עמומה או לא קשורה לעריכה — החזר understood=false עם clarification קצרה בעברית. ' +
      'צבעים תמיד כ-hex. scope: current=האלמנט הנבחר, similar=דומים, project=הכל. ' +
      'אל תמציא eventId — השתמש רק במזהים מהרשימה או השאר ריק.',
    messages: [
      {
        role: 'user',
        content:
          `הקשר הפרויקט:\n${JSON.stringify(contextDesc)}\n\nפקודת המשתמש: ${message}`,
      },
    ],
    output_config: {
      format: { type: 'json_schema', schema: OPERATION_SCHEMA as unknown as Record<string, unknown> },
    },
  } as unknown as Anthropic.MessageCreateParamsNonStreaming);

  const textBlock = response.content.find((b) => b.type === 'text');
  if (!textBlock || textBlock.type !== 'text') {
    return { op: null, clarification: 'לא התקבלה תשובה מהמודל.' };
  }
  const parsed = JSON.parse(textBlock.text) as {
    understood: boolean;
    operation?: EditOperation['operation'];
    target?: { scope: EditOperation['target']['scope']; type?: string; eventId?: string };
    changes?: Record<string, unknown>;
    clarification?: string;
  };

  if (!parsed.understood || !parsed.operation || !parsed.target) {
    return { op: null, clarification: parsed.clarification };
  }

  const type = parsed.target.type === 'any' ? undefined : parsed.target.type;
  return {
    op: {
      operation: parsed.operation,
      target: {
        scope: parsed.target.scope,
        type: type as EditOperation['target']['type'],
        eventId: parsed.target.eventId ?? (parsed.target.scope === 'current' ? ctx.selectedId : undefined),
        timeRange: parsed.target.scope === 'time_range' ? ctx.timeRange : undefined,
      },
      changes: parsed.changes ?? {},
    },
  };
}
