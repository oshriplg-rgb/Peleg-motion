/**
 * REST API של Motion AI.
 *
 * עקרון מנחה: אין endpoint שמחזיר "הצלחה" בלי שה-State השתנה בפועל.
 * כל שינוי עובר דרך applyOperation שמאמת את התוצאה מול ה-State החדש.
 */

import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { EditOperation, Project, Scope } from '@motion/shared';
import {
  OpError,
  applyOperation,
  buildEditPlan,
  makeId,
  mergeSegments,
  nudgeSegmentTiming,
  segmentWords,
  splitSegment,
  summarizeOperation,
  updateSegmentText,
} from '@motion/shared';
import * as store from './store.js';
import { availableProviders, transcribe } from './transcribe/index.js';
import { parseCommand, type ParseContext } from './chat/ruleParser.js';
import { llmAvailable, llmParseCommand } from './chat/llm.js';
import { buildAss, burnSubtitles, exportPaths, ffmpegAvailable } from './export/ass.js';

export const router = Router();

const upload = multer({
  storage: multer.diskStorage({
    destination: store.UPLOADS_DIR,
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.mp4';
      cb(null, `${randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 2 * 1024 * 1024 * 1024 },
});

function requireProject(id: string): Project {
  const p = store.getProject(id);
  if (!p) {
    const err = new Error('הפרויקט לא נמצא');
    (err as Error & { status?: number }).status = 404;
    throw err;
  }
  return p;
}

// ---------- מידע על המערכת ----------

router.get('/capabilities', (_req, res) => {
  res.json({
    transcriptionProviders: availableProviders(),
    chatLlm: llmAvailable(),
    ffmpeg: ffmpegAvailable(),
  });
});

// ---------- פרויקטים ----------

router.get('/projects', (_req, res) => {
  res.json(store.listProjects());
});

router.post('/projects', upload.single('video'), (req, res) => {
  const { name, language = 'he', format = '9:16', editingLevel = 'balanced' } = req.body;
  const project = store.createProject({
    name: name || 'פרויקט חדש',
    language,
    format,
    editingLevel,
  });
  if (req.file) {
    project.video = {
      url: `/uploads/${req.file.filename}`,
      filename: req.file.filename,
      duration: 0,
      width: 0,
      height: 0,
    };
    store.saveProject(project);
  }
  res.status(201).json(project);
});

router.get('/projects/:id', (req, res) => {
  res.json(requireProject(req.params.id));
});

router.delete('/projects/:id', (req, res) => {
  res.json({ deleted: store.deleteProject(req.params.id) });
});

/** הקליינט מדווח metadata של הווידאו אחרי טעינה (duration/dimensions) */
router.patch('/projects/:id/video-meta', (req, res) => {
  const { duration, width, height } = req.body;
  const project = store.mutate(
    req.params.id,
    (p) => {
      if (p.video) {
        if (typeof duration === 'number') p.video.duration = duration;
        if (typeof width === 'number') p.video.width = width;
        if (typeof height === 'number') p.video.height = height;
      }
      return p;
    },
    { recordHistory: false },
  );
  res.json(project);
});

// ---------- תמלול (מסך 1 → 2) ----------

router.post('/projects/:id/transcribe', async (req, res) => {
  const project = requireProject(req.params.id);
  if (!project.video) {
    res.status(400).json({ error: 'לא הועלה סרטון לפרויקט.' });
    return;
  }
  const provider = req.body?.provider as string | undefined;
  const videoPath = path.join(store.UPLOADS_DIR, project.video.filename);

  store.mutate(req.params.id, (p) => ({ ...p, status: 'transcribing' }), { recordHistory: false });

  try {
    const result = await transcribe(
      videoPath,
      project.language,
      provider,
      project.video.duration || undefined,
    );
    const segments = segmentWords(result.words, project.settings);
    const updated = store.mutate(
      req.params.id,
      (p) => ({
        ...p,
        status: 'transcript_review',
        transcript: {
          provider: result.provider,
          language: p.language,
          segments,
          approved: false,
        },
      }),
      { recordHistory: false },
    );
    res.json(updated);
  } catch (e) {
    store.mutate(req.params.id, (p) => ({ ...p, status: 'new' }), { recordHistory: false });
    res.status(500).json({ error: (e as Error).message });
  }
});

// ---------- עריכת תמלול (מסך 2) ----------

router.post('/projects/:id/transcript/segment-text', (req, res) => {
  const { segmentId, text } = req.body;
  const project = store.mutate(req.params.id, (p) => {
    if (!p.transcript) throw new OpError('אין תמלול לפרויקט.');
    p.transcript.segments = updateSegmentText(p.transcript.segments, segmentId, text);
    return p;
  });
  res.json(project);
});

router.post('/projects/:id/transcript/merge', (req, res) => {
  const { segmentId } = req.body;
  const project = store.mutate(req.params.id, (p) => {
    if (!p.transcript) throw new OpError('אין תמלול לפרויקט.');
    p.transcript.segments = mergeSegments(p.transcript.segments, segmentId);
    return p;
  });
  res.json(project);
});

router.post('/projects/:id/transcript/split', (req, res) => {
  const { segmentId, wordIndex } = req.body;
  const project = store.mutate(req.params.id, (p) => {
    if (!p.transcript) throw new OpError('אין תמלול לפרויקט.');
    p.transcript.segments = splitSegment(p.transcript.segments, segmentId, wordIndex);
    return p;
  });
  res.json(project);
});

router.post('/projects/:id/transcript/timing', (req, res) => {
  const { segmentId, startDelta = 0, endDelta = 0 } = req.body;
  const project = store.mutate(req.params.id, (p) => {
    if (!p.transcript) throw new OpError('אין תמלול לפרויקט.');
    p.transcript.segments = nudgeSegmentTiming(p.transcript.segments, segmentId, startDelta, endDelta);
    return p;
  });
  res.json(project);
});

/** שינוי מילים-לשורה + סגמנטציה מחדש של כל התמלול */
router.post('/projects/:id/transcript/resegment', (req, res) => {
  const { maxWordsPerLine, maxLines } = req.body;
  const project = store.mutate(req.params.id, (p) => {
    if (!p.transcript) throw new OpError('אין תמלול לפרויקט.');
    if (typeof maxWordsPerLine === 'number') p.settings.maxWordsPerLine = maxWordsPerLine;
    if (typeof maxLines === 'number') p.settings.maxLines = maxLines;
    const allWords = p.transcript.segments.flatMap((s) => s.words);
    p.transcript.segments = segmentWords(allWords, p.settings);
    return p;
  });
  res.json(project);
});

/** אישור תמלול → בניית תוכנית עריכה → מעבר לעורך */
router.post('/projects/:id/transcript/approve', (req, res) => {
  const project = store.mutate(req.params.id, (p) => {
    if (!p.transcript) throw new OpError('אין תמלול לפרויקט.');
    p.transcript.approved = true;
    p.events = buildEditPlan(p);
    p.status = 'editing';
    return p;
  });
  res.json(project);
});

// ---------- פעולות עריכה (העורך + הצ׳אט) ----------

interface PendingOp {
  id: string;
  projectId: string;
  op: EditOperation;
  selectedId?: string;
  createdAt: number;
}

const pendingOps = new Map<string, PendingOp>();

function applyAndSave(projectId: string, op: EditOperation, selectedId?: string) {
  let result: ReturnType<typeof applyOperation> | undefined;
  const project = store.mutate(projectId, (p) => {
    result = applyOperation(p, op, selectedId);
    return result.project;
  });
  return { project, result: result! };
}

/**
 * יישום ישיר של פעולה (מ-Properties, גרירה, טיימליין).
 * מחזיר את הפרויקט המעודכן + דו״ח אימות.
 */
router.post('/projects/:id/ops', (req, res) => {
  const { op, selectedId } = req.body as { op: EditOperation; selectedId?: string };
  try {
    const { project, result } = applyAndSave(req.params.id, op, selectedId);
    res.json({
      project,
      affectedIds: result.affectedIds,
      verification: result.verification,
    });
  } catch (e) {
    if (e instanceof OpError) {
      res.status(422).json({ error: e.message });
    } else {
      throw e;
    }
  }
});

// ---------- Edit Chat ----------

/**
 * שלב 1+2+3: הבנת הבקשה → פעולה מובנית → סיכום.
 * לא משנה את ה-State! מחזיר pendingOpId שהמשתמש מאשר ב-confirm.
 */
router.post('/projects/:id/chat', async (req, res) => {
  const project = requireProject(req.params.id);
  const {
    message,
    selectedId,
    scope = 'current',
    timeRange,
    currentTime,
  } = req.body as {
    message: string;
    selectedId?: string;
    scope?: Scope;
    timeRange?: { start: number; end: number };
    currentTime?: number;
  };

  if (!message || typeof message !== 'string') {
    res.status(400).json({ error: 'חסרה הודעה.' });
    return;
  }

  const selectedType = project.events.find((e) => e.id === selectedId)?.type;
  const ctx: ParseContext = { selectedId, selectedType, uiScope: scope, timeRange, currentTime };

  let op = parseCommand(message, ctx);
  let clarification: string | undefined;

  if (!op && llmAvailable()) {
    try {
      const llmResult = await llmParseCommand(message, project, ctx);
      op = llmResult.op;
      clarification = llmResult.clarification;
    } catch (e) {
      clarification = `שגיאה בניתוח הפקודה: ${(e as Error).message}`;
    }
  }

  if (!op) {
    res.json({
      understood: false,
      reply:
        clarification ??
        'לא הצלחתי לתרגם את הבקשה לפעולת עריכה. נסו למשל: "תשנה את הצבע לכחול", "תזיז למעלה", "תדגיש את המילה כסף", "תמחק את הכתובית".',
    });
    return;
  }

  const summary = summarizeOperation(project, op, selectedId);
  if (summary.affectedCount === 0 && op.operation !== 'add_event') {
    res.json({ understood: true, reply: summary.text, noTargets: true });
    return;
  }

  const pendingId = makeId('pending');
  pendingOps.set(pendingId, {
    id: pendingId,
    projectId: project.id,
    op,
    selectedId,
    createdAt: Date.now(),
  });
  // ניקוי pending ישנים
  for (const [k, v] of pendingOps) {
    if (Date.now() - v.createdAt > 10 * 60_000) pendingOps.delete(k);
  }

  res.json({
    understood: true,
    pendingOpId: pendingId,
    op,
    summary,
  });
});

/** שלב 4+5: יישום + אימות. הודעת ההצלחה נבנית מדו״ח האימות בלבד. */
router.post('/projects/:id/chat/confirm', (req, res) => {
  const { pendingOpId } = req.body as { pendingOpId: string };
  const pending = pendingOps.get(pendingOpId);
  if (!pending || pending.projectId !== req.params.id) {
    res.status(404).json({ error: 'הפעולה הממתינה לא נמצאה (ייתכן שפג תוקפה).' });
    return;
  }
  pendingOps.delete(pendingOpId);
  try {
    const { project, result } = applyAndSave(req.params.id, pending.op, pending.selectedId);
    const okCount = result.verification.checks.filter((c) => c.ok).length;
    res.json({
      project,
      affectedIds: result.affectedIds,
      verification: result.verification,
      reply: `בוצע ואומת: ${okCount} שינויים הוחלו על ${result.affectedIds.length} אלמנטים. ה-State עודכן בפועל.`,
    });
  } catch (e) {
    if (e instanceof OpError) {
      res.status(422).json({ error: e.message });
    } else {
      throw e;
    }
  }
});

router.post('/projects/:id/chat/cancel', (req, res) => {
  const { pendingOpId } = req.body as { pendingOpId: string };
  pendingOps.delete(pendingOpId);
  res.json({ cancelled: true });
});

// ---------- Undo / Redo ----------

router.post('/projects/:id/undo', (req, res) => {
  const project = store.undo(req.params.id);
  if (!project) {
    res.status(422).json({ error: 'אין פעולה לביטול.' });
    return;
  }
  res.json({ project, history: store.historyInfo(req.params.id) });
});

router.post('/projects/:id/redo', (req, res) => {
  const project = store.redo(req.params.id);
  if (!project) {
    res.status(422).json({ error: 'אין פעולה לשחזור.' });
    return;
  }
  res.json({ project, history: store.historyInfo(req.params.id) });
});

router.get('/projects/:id/history', (req, res) => {
  res.json(store.historyInfo(req.params.id));
});

// ---------- ייצוא ----------

router.post('/projects/:id/export', async (req, res) => {
  const project = requireProject(req.params.id);
  if (!project.video) {
    res.status(400).json({ error: 'אין סרטון בפרויקט.' });
    return;
  }
  const paths = exportPaths(store.EXPORTS_DIR, project.id);
  const ass = buildAss(project);
  fs.writeFileSync(paths.ass, ass, 'utf8');

  if (!ffmpegAvailable()) {
    res.json({
      assUrl: `/exports/${path.basename(paths.ass)}`,
      mp4Url: null,
      note: 'ffmpeg לא מותקן בשרת — נוצר קובץ כתוביות ASS בלבד. התקינו ffmpeg לרנדר MP4.',
    });
    return;
  }

  try {
    const videoPath = path.join(store.UPLOADS_DIR, project.video.filename);
    await burnSubtitles(videoPath, paths.ass, paths.mp4);
    res.json({
      assUrl: `/exports/${path.basename(paths.ass)}`,
      mp4Url: `/exports/${path.basename(paths.mp4)}`,
    });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});
