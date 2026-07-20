/**
 * מודל הנתונים המרכזי של PELEG Motion AI.
 *
 * עקרון יסוד (סעיף 9 במסמך המסירה): כל החלטת עריכה היא Event/Object
 * בתוך Project State. הצ׳אט, ה-Properties, הטיימליין והגרירה בנגן —
 * כולם משנים את אותם אובייקטים דרך אותו מנוע פעולות.
 */

export type Language = 'he' | 'en';
export type AspectFormat = '9:16' | '16:9' | '1:1' | '4:5';
export type EditingLevel = 'minimal' | 'balanced' | 'dynamic';

export type ProjectStatus =
  | 'new'              // הועלה סרטון, טרם תומלל
  | 'transcribing'     // תמלול רץ
  | 'transcript_review'// מסך 2 — בדיקת תמלול
  | 'editing';         // מסך 3 — עורך

// ---------- תמלול ----------

export interface TranscriptWord {
  id: string;
  text: string;
  start: number; // שניות
  end: number;
}

export interface TranscriptSegment {
  id: string;
  words: TranscriptWord[];
  start: number;
  end: number;
}

export interface Transcript {
  provider: string; // 'openai-whisper' | 'mock' | ...
  language: Language;
  segments: TranscriptSegment[];
  approved: boolean;
}

// ---------- Events ----------

export type EventType =
  | 'subtitle'
  | 'title'
  | 'keyword'
  | 'zoom'
  | 'broll'
  | 'icon'
  | 'counter'
  | 'shape'
  | 'transition'
  | 'sound'
  | 'music';

export interface Position {
  x: number; // אחוזים 0..100 מרוחב הפריים
  y: number; // אחוזים 0..100 מגובה הפריים
}

export interface SubtitleStyle {
  fontFamily: string;
  fontSize: number; // px ביחס לפריים ברוחב 1080
  color: string;
  highlightColor: string;
  backgroundColor?: string;
  bold?: boolean;
  strokeColor?: string;
  strokeWidth?: number;
}

export type InAnimation = 'word-pop' | 'fade' | 'slide-up' | 'karaoke' | 'none';
export type OutAnimation = 'fade' | 'slide-down' | 'none';

export interface AnimationSpec {
  in: InAnimation;
  out: OutAnimation;
  duration: number; // שניות
}

export interface BaseEvent {
  id: string;
  type: EventType;
  startTime: number;
  endTime: number;
  layer: string; // מזהה שכבה בטיימליין
  scopeTags: string[];
}

export interface SubtitleWord {
  text: string;
  start: number;
  end: number;
  emphasis?: boolean; // מילת מפתח מודגשת
}

export interface SubtitleEvent extends BaseEvent {
  type: 'subtitle';
  text: string;
  words: SubtitleWord[];
  maxLines: number;
  position: Position;
  style: SubtitleStyle;
  animation: AnimationSpec;
  /** קישור לסגמנט התמלול שממנו נוצר — מאפשר עדכון מקומי בלי לבנות הכל מחדש */
  sourceSegmentId?: string;
}

export interface TitleEvent extends BaseEvent {
  type: 'title';
  text: string;
  position: Position;
  style: SubtitleStyle;
  animation: AnimationSpec;
}

export interface ZoomEvent extends BaseEvent {
  type: 'zoom';
  scale: number;          // 1.0 = ללא זום
  origin: Position;       // מוקד הזום
  easing: 'linear' | 'ease-in-out' | 'ease-out';
  reason?: string;        // למה הוחלט על הזום (משפט מפתח, הדגשה...)
}

export interface BrollEvent extends BaseEvent {
  type: 'broll';
  source: 'stock' | 'generated' | 'graphic';
  description: string; // מה הוויזואל אמור להראות
  url?: string;
}

export type AnyEvent = SubtitleEvent | TitleEvent | ZoomEvent | BrollEvent;

// ---------- פרויקט ----------

export interface VideoMeta {
  url: string;       // נתיב הגשה מהשרת
  filename: string;
  duration: number;  // שניות; 0 אם לא ידוע עדיין (הקליינט מעדכן מ-metadata)
  width: number;
  height: number;
}

export interface ProjectSettings {
  maxWordsPerLine: number;
  maxLines: number;
}

export interface Project {
  id: string;
  name: string;
  createdAt: string;
  status: ProjectStatus;
  language: Language;
  format: AspectFormat;
  editingLevel: EditingLevel;
  video: VideoMeta | null;
  transcript: Transcript | null;
  settings: ProjectSettings;
  events: AnyEvent[];
}

export const DEFAULT_SETTINGS: ProjectSettings = {
  maxWordsPerLine: 4,
  maxLines: 2,
};

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  fontFamily: 'Heebo',
  fontSize: 64,
  color: '#FFFFFF',
  highlightColor: '#FFD84D',
  strokeColor: '#000000',
  strokeWidth: 3,
  bold: true,
};

export function isStyledEvent(ev: AnyEvent): ev is SubtitleEvent | TitleEvent {
  return ev.type === 'subtitle' || ev.type === 'title';
}
