/**
 * Project State store: קבצי JSON על הדיסק + היסטוריית Undo/Redo בזיכרון.
 * כל מוטציה עוברת דרך mutate() כדי שההיסטוריה תישאר עקבית.
 */

import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Project } from '@motion/shared';
import { DEFAULT_SETTINGS } from '@motion/shared';

const DATA_DIR = path.resolve(import.meta.dirname, '../data');
export const PROJECTS_DIR = path.join(DATA_DIR, 'projects');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const EXPORTS_DIR = path.join(DATA_DIR, 'exports');

for (const dir of [DATA_DIR, PROJECTS_DIR, UPLOADS_DIR, EXPORTS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

const MAX_HISTORY = 100;

interface History {
  past: Project[];
  future: Project[];
}

const histories = new Map<string, History>();

function projectPath(id: string): string {
  // מזהים נוצרים אצלנו (UUID) — אבל מסננים בכל זאת נגד path traversal
  if (!/^[\w-]+$/.test(id)) throw new Error('invalid project id');
  return path.join(PROJECTS_DIR, `${id}.json`);
}

export function createProject(input: {
  name: string;
  language: Project['language'];
  format: Project['format'];
  editingLevel: Project['editingLevel'];
}): Project {
  const project: Project = {
    id: randomUUID(),
    name: input.name,
    createdAt: new Date().toISOString(),
    status: 'new',
    language: input.language,
    format: input.format,
    editingLevel: input.editingLevel,
    video: null,
    transcript: null,
    settings: { ...DEFAULT_SETTINGS },
    events: [],
  };
  saveProject(project);
  return project;
}

export function listProjects(): Project[] {
  return fs
    .readdirSync(PROJECTS_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(PROJECTS_DIR, f), 'utf8')) as Project)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getProject(id: string): Project | null {
  const p = projectPath(id);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8')) as Project;
}

export function saveProject(project: Project): void {
  fs.writeFileSync(projectPath(project.id), JSON.stringify(project, null, 2));
}

export function deleteProject(id: string): boolean {
  const p = projectPath(id);
  if (!fs.existsSync(p)) return false;
  fs.unlinkSync(p);
  histories.delete(id);
  return true;
}

function historyFor(id: string): History {
  let h = histories.get(id);
  if (!h) {
    h = { past: [], future: [] };
    histories.set(id, h);
  }
  return h;
}

/**
 * מוטציה עם רישום היסטוריה. ה-mutator מקבל את הפרויקט הנוכחי ומחזיר חדש
 * (או זורק). שמירה מתבצעת רק אם המוטציה הצליחה.
 */
export function mutate(
  id: string,
  mutator: (project: Project) => Project,
  opts: { recordHistory?: boolean } = {},
): Project {
  const current = getProject(id);
  if (!current) throw new Error('project not found');
  const next = mutator(structuredClone(current));
  if (opts.recordHistory !== false) {
    const h = historyFor(id);
    h.past.push(current);
    if (h.past.length > MAX_HISTORY) h.past.shift();
    h.future = [];
  }
  saveProject(next);
  return next;
}

export function undo(id: string): Project | null {
  const h = historyFor(id);
  const prev = h.past.pop();
  if (!prev) return null;
  const current = getProject(id);
  if (current) h.future.push(current);
  saveProject(prev);
  return prev;
}

export function redo(id: string): Project | null {
  const h = historyFor(id);
  const next = h.future.pop();
  if (!next) return null;
  const current = getProject(id);
  if (current) h.past.push(current);
  saveProject(next);
  return next;
}

export function historyInfo(id: string): { undoDepth: number; redoDepth: number } {
  const h = historyFor(id);
  return { undoDepth: h.past.length, redoDepth: h.future.length };
}
