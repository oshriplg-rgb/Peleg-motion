import { useState } from 'react';
import type { TitleEvent, ZoomEvent } from '@motion/shared';
import { DEFAULT_SUBTITLE_STYLE, makeId } from '@motion/shared';
import { api } from '../api';
import { useApp } from '../store';

/**
 * ספריית אלמנטים — הוספת אירועים חדשים בנקודת הזמן הנוכחית.
 * גם ההוספה היא EditOperation (add_event) — נרשמת בהיסטוריה וניתנת ל-Undo.
 */
export function Library() {
  const { project, currentTime, applyOp, select } = useApp();
  const [exporting, setExporting] = useState(false);
  const [exportResult, setExportResult] = useState<string | null>(null);

  if (!project) return null;

  const addTitle = async () => {
    const ev: TitleEvent = {
      id: makeId('title'),
      type: 'title',
      startTime: Math.round(currentTime * 10) / 10,
      endTime: Math.round((currentTime + 3) * 10) / 10,
      layer: 'titles',
      scopeTags: ['user-title'],
      text: 'כותרת חדשה',
      position: { x: 50, y: 25 },
      style: { ...DEFAULT_SUBTITLE_STYLE, fontSize: 88, highlightColor: '#4F7CFF' },
      animation: { in: 'slide-up', out: 'fade', duration: 0.3 },
    };
    await applyOp({ operation: 'add_event', target: { scope: 'current' }, changes: { event: ev } });
    select(ev.id);
  };

  const addZoom = async () => {
    const ev: ZoomEvent = {
      id: makeId('zoom'),
      type: 'zoom',
      startTime: Math.round(currentTime * 10) / 10,
      endTime: Math.round((currentTime + 2.5) * 10) / 10,
      layer: 'motion',
      scopeTags: ['user-zoom'],
      scale: 1.15,
      origin: { x: 50, y: 40 },
      easing: 'ease-in-out',
      reason: 'נוסף ידנית',
    };
    await applyOp({ operation: 'add_event', target: { scope: 'current' }, changes: { event: ev } });
    select(ev.id);
  };

  const doExport = async () => {
    setExporting(true);
    setExportResult(null);
    try {
      const res = await api.exportProject(project.id);
      setExportResult(res.mp4Url ?? res.assUrl);
      if (res.note) useApp.getState().setError(res.note);
    } catch (e) {
      useApp.getState().setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="library-panel">
      <h3>ספרייה</h3>
      <button onClick={addTitle}>+ כותרת</button>
      <button onClick={addZoom}>+ זום</button>
      <button disabled title="יגיע בשלב הבא — אחרי ייצוב הכתוביות (סדר עדיפויות סעיף 12)">
        + B-roll (בקרוב)
      </button>
      <div style={{ flex: 1 }} />
      <h3>ייצוא</h3>
      <button className="primary" onClick={doExport} disabled={exporting}>
        {exporting ? 'מייצא…' : 'ייצוא סופי'}
      </button>
      {exportResult && (
        <a
          href={exportResult}
          download
          style={{ fontSize: 12, color: 'var(--accent)', textAlign: 'center' }}
        >
          הורדת הקובץ ↓
        </a>
      )}
    </div>
  );
}
