import { useState } from 'react';
import type { AnyEvent, SubtitleEvent, TitleEvent, ZoomEvent } from '@motion/shared';
import { selectedEvent, useApp } from '../store';

/**
 * חלון Properties — עריכה נקודתית של האלמנט הנבחר.
 * כל שינוי עובר דרך מנוע הפעולות (applyOp) → היסטוריה + אימות, כמו הצ׳אט.
 */
export function Properties() {
  const { project, selectedEventId, applyOp } = useApp();
  const event = selectedEvent(project, selectedEventId);

  if (!event) {
    return (
      <div className="props-panel">
        <h3>מאפיינים</h3>
        <div className="empty-hint">בחרו אלמנט בנגן או בטיימליין</div>
      </div>
    );
  }

  return (
    <div className="props-panel">
      <h3>מאפיינים · {typeName(event)}</h3>
      <TimingProps event={event} applyOp={applyOp} />
      {(event.type === 'subtitle' || event.type === 'title') && (
        <StyledProps event={event} applyOp={applyOp} />
      )}
      {event.type === 'zoom' && <ZoomProps event={event} applyOp={applyOp} />}
      <button
        className="danger"
        onClick={() =>
          applyOp({
            operation: 'delete_events',
            target: { scope: 'current', eventId: event.id },
            changes: {},
          }).then(() => useApp.getState().select(null))
        }
      >
        מחיקת האלמנט
      </button>
    </div>
  );
}

function typeName(e: AnyEvent): string {
  return { subtitle: 'כתובית', title: 'כותרת', zoom: 'זום', broll: 'B-roll' }[e.type as string] ?? e.type;
}

type ApplyFn = ReturnType<typeof useApp.getState>['applyOp'];

function TimingProps({ event, applyOp }: { event: AnyEvent; applyOp: ApplyFn }) {
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);

  const commit = () => {
    const s = start !== null ? Number(start) : event.startTime;
    const e = end !== null ? Number(end) : event.endTime;
    setStart(null);
    setEnd(null);
    if (Number.isNaN(s) || Number.isNaN(e)) return;
    if (s === event.startTime && e === event.endTime) return;
    applyOp({
      operation: 'update_timing',
      target: { scope: 'current', eventId: event.id },
      changes: { start: s, end: e },
    }).catch(() => {});
  };

  return (
    <div className="row2">
      <div className="field">
        <label>התחלה (ש׳)</label>
        <input
          type="number"
          step="0.1"
          value={start ?? event.startTime}
          onChange={(e) => setStart(e.target.value)}
          onBlur={commit}
        />
      </div>
      <div className="field">
        <label>סיום (ש׳)</label>
        <input
          type="number"
          step="0.1"
          value={end ?? event.endTime}
          onChange={(e) => setEnd(e.target.value)}
          onBlur={commit}
        />
      </div>
    </div>
  );
}

function StyledProps({
  event,
  applyOp,
}: {
  event: SubtitleEvent | TitleEvent;
  applyOp: ApplyFn;
}) {
  const [text, setText] = useState<string | null>(null);

  const style = (changes: Record<string, unknown>) =>
    applyOp({
      operation: 'update_style',
      target: { scope: 'current', eventId: event.id },
      changes,
    }).catch(() => {});

  const anim = (changes: Record<string, unknown>) =>
    applyOp({
      operation: 'update_animation',
      target: { scope: 'current', eventId: event.id },
      changes,
    }).catch(() => {});

  return (
    <>
      <div className="field">
        <label>טקסט</label>
        <textarea
          dir="rtl"
          value={text ?? event.text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            if (text !== null && text.trim() && text !== event.text) {
              applyOp({
                operation: 'update_text',
                target: { scope: 'current', eventId: event.id },
                changes: { text: text.trim() },
              }).catch(() => {});
            }
            setText(null);
          }}
        />
      </div>
      <div className="row2">
        <div className="field">
          <label>צבע טקסט</label>
          <input
            type="color"
            value={event.style.color}
            onChange={(e) => style({ color: e.target.value })}
          />
        </div>
        <div className="field">
          <label>צבע הדגשה</label>
          <input
            type="color"
            value={event.style.highlightColor}
            onChange={(e) => style({ highlightColor: e.target.value })}
          />
        </div>
      </div>
      <div className="row2">
        <div className="field">
          <label>גודל גופן</label>
          <input
            type="number"
            value={event.style.fontSize}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (v >= 12 && v <= 400) style({ fontSize: v });
            }}
          />
        </div>
        <div className="field">
          <label>גופן</label>
          <select
            value={event.style.fontFamily}
            onChange={(e) => style({ fontFamily: e.target.value })}
          >
            <option value="Heebo">Heebo</option>
            <option value="Rubik">Rubik</option>
          </select>
        </div>
      </div>
      <div className="row2">
        <div className="field">
          <label>אנימציית כניסה</label>
          <select
            value={event.animation.in}
            onChange={(e) => anim({ in: e.target.value })}
          >
            <option value="word-pop">Word Pop</option>
            <option value="karaoke">קריוקי</option>
            <option value="fade">Fade</option>
            <option value="slide-up">Slide Up</option>
            <option value="none">ללא</option>
          </select>
        </div>
        <div className="field">
          <label>אנימציית יציאה</label>
          <select
            value={event.animation.out}
            onChange={(e) => anim({ out: e.target.value })}
          >
            <option value="fade">Fade</option>
            <option value="slide-down">Slide Down</option>
            <option value="none">ללא</option>
          </select>
        </div>
      </div>
      <div className="row2">
        <div className="field">
          <label>מיקום X (%)</label>
          <input
            type="number"
            value={Math.round(event.position.x)}
            onChange={(e) =>
              applyOp({
                operation: 'update_position',
                target: { scope: 'current', eventId: event.id },
                changes: { x: Number(e.target.value) },
              }).catch(() => {})
            }
          />
        </div>
        <div className="field">
          <label>מיקום Y (%)</label>
          <input
            type="number"
            value={Math.round(event.position.y)}
            onChange={(e) =>
              applyOp({
                operation: 'update_position',
                target: { scope: 'current', eventId: event.id },
                changes: { y: Number(e.target.value) },
              }).catch(() => {})
            }
          />
        </div>
      </div>
      {event.type === 'subtitle' && (
        <div className="field">
          <label>הדגשת מילים (לחיצה להחלפה)</label>
          <div className="segment-words">
            {event.words.map((w, i) => (
              <span
                key={i}
                className="w"
                style={{
                  color: w.emphasis ? event.style.highlightColor : undefined,
                  fontWeight: w.emphasis ? 700 : 400,
                }}
                onClick={() =>
                  applyOp({
                    operation: 'set_emphasis',
                    target: { scope: 'current', eventId: event.id },
                    changes: { word: w.text, emphasis: !w.emphasis },
                  }).catch(() => {})
                }
              >
                {w.text}
              </span>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function ZoomProps({ event, applyOp }: { event: ZoomEvent; applyOp: ApplyFn }) {
  return (
    <div className="field">
      <label>עוצמת זום ×{event.scale}</label>
      <input
        type="range"
        min="1"
        max="2"
        step="0.05"
        value={event.scale}
        onChange={(e) => {
          const target = Number(e.target.value);
          const factor = target / event.scale;
          if (Math.abs(factor - 1) < 0.001) return;
          applyOp({
            operation: 'resize',
            target: { scope: 'current', eventId: event.id },
            changes: { factor },
          }).catch(() => {});
        }}
      />
      {event.reason && (
        <small style={{ color: 'var(--text-dim)' }}>סיבת הזום: {event.reason}</small>
      )}
    </div>
  );
}
