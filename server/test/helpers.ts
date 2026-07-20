import type { Project, SubtitleEvent, ZoomEvent } from '@motion/shared';
import { DEFAULT_SETTINGS, DEFAULT_SUBTITLE_STYLE } from '@motion/shared';

export function makeSubtitle(overrides: Partial<SubtitleEvent> = {}): SubtitleEvent {
  const start = overrides.startTime ?? 1;
  const end = overrides.endTime ?? 3;
  const text = overrides.text ?? 'את חייבת להבין דבר אחד';
  const words =
    overrides.words ??
    text.split(' ').map((w, i, arr) => ({
      text: w,
      start: start + ((end - start) * i) / arr.length,
      end: start + ((end - start) * (i + 1)) / arr.length,
    }));
  return {
    id: overrides.id ?? `sub_${Math.random().toString(36).slice(2, 8)}`,
    type: 'subtitle',
    startTime: start,
    endTime: end,
    layer: 'subtitles',
    scopeTags: overrides.scopeTags ?? ['main-subtitle'],
    text,
    words,
    maxLines: 2,
    position: overrides.position ?? { x: 50, y: 72 },
    style: { ...DEFAULT_SUBTITLE_STYLE, ...(overrides.style ?? {}) },
    animation: overrides.animation ?? { in: 'word-pop', out: 'fade', duration: 0.25 },
    ...overrides,
  } as SubtitleEvent;
}

export function makeZoom(overrides: Partial<ZoomEvent> = {}): ZoomEvent {
  return {
    id: overrides.id ?? `zoom_${Math.random().toString(36).slice(2, 8)}`,
    type: 'zoom',
    startTime: overrides.startTime ?? 5,
    endTime: overrides.endTime ?? 8,
    layer: 'motion',
    scopeTags: ['content-zoom'],
    scale: overrides.scale ?? 1.15,
    origin: { x: 50, y: 40 },
    easing: 'ease-in-out',
    ...overrides,
  } as ZoomEvent;
}

export function makeProject(events: Project['events'] = []): Project {
  return {
    id: 'test-project',
    name: 'בדיקה',
    createdAt: new Date().toISOString(),
    status: 'editing',
    language: 'he',
    format: '9:16',
    editingLevel: 'balanced',
    video: null,
    transcript: null,
    settings: { ...DEFAULT_SETTINGS },
    events,
  };
}
