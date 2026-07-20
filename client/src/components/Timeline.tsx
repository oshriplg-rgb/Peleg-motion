import { useMemo, useRef } from 'react';
import type { AnyEvent } from '@motion/shared';
import { useApp } from '../store';

const PX_PER_SEC = 40;

const TRACKS: { layer: string; label: string; types: string[] }[] = [
  { layer: 'subtitles', label: 'כתוביות', types: ['subtitle'] },
  { layer: 'titles', label: 'כותרות', types: ['title', 'keyword'] },
  { layer: 'motion', label: 'תנועה', types: ['zoom', 'transition'] },
  { layer: 'broll', label: 'B-roll', types: ['broll', 'icon', 'counter', 'shape'] },
];

function fmt(t: number): string {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const d = Math.floor((t % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
}

function eventLabel(e: AnyEvent): string {
  if (e.type === 'subtitle' || e.type === 'title') return e.text;
  if (e.type === 'zoom') return `זום ×${e.scale}`;
  if (e.type === 'broll') return e.description;
  return (e as AnyEvent).type;
}

export function Timeline() {
  const { project, currentTime, selectedEventId, select, undo, redo } = useApp();
  const bodyRef = useRef<HTMLDivElement>(null);

  const duration = useMemo(() => {
    if (!project) return 0;
    const videoDur = project.video?.duration ?? 0;
    const lastEvent = Math.max(0, ...project.events.map((e) => e.endTime));
    return Math.max(videoDur, lastEvent, 10);
  }, [project]);

  if (!project) return null;

  const width = duration * PX_PER_SEC;

  const seek = (t: number) => {
    window.dispatchEvent(new CustomEvent('motion:seek', { detail: Math.max(0, t) }));
  };

  return (
    <div className="timeline">
      <div className="timeline-controls">
        <button
          className="small"
          onClick={() => {
            const v = document.querySelector<HTMLVideoElement>('.player-frame video');
            if (v) (v.paused ? v.play() : v.pause());
          }}
        >
          ▶ / ⏸
        </button>
        <span className="timeline-time">
          {fmt(currentTime)} / {fmt(duration)}
        </span>
        <div style={{ flex: 1 }} />
        <button className="small" onClick={undo} title="ביטול (Undo)">
          ↶ בטל
        </button>
        <button className="small" onClick={redo} title="שחזור (Redo)">
          ↷ שחזר
        </button>
      </div>
      <div className="timeline-body" ref={bodyRef}>
        <div className="timeline-inner" style={{ width }}>
          <div
            className="timeline-ruler"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              seek((e.clientX - rect.left + (bodyRef.current?.scrollLeft ?? 0) * 0) / PX_PER_SEC);
            }}
          >
            {Array.from({ length: Math.ceil(duration) + 1 }, (_, i) => (
              <span key={i} className="tick" style={{ left: i * PX_PER_SEC }}>
                {i % 5 === 0 ? fmt(i).slice(0, 5) : ''}
              </span>
            ))}
          </div>

          {TRACKS.map((track) => {
            const events = project.events.filter((e) => track.types.includes(e.type));
            return (
              <div key={track.layer} className="timeline-track">
                <span className="track-label">{track.label}</span>
                {events.map((e) => (
                  <div
                    key={e.id}
                    className={`timeline-event ${e.type} ${selectedEventId === e.id ? 'selected' : ''}`}
                    style={{
                      left: e.startTime * PX_PER_SEC,
                      width: Math.max(8, (e.endTime - e.startTime) * PX_PER_SEC),
                    }}
                    title={eventLabel(e)}
                    onClick={() => {
                      select(e.id);
                      seek(e.startTime + 0.01);
                    }}
                  >
                    {eventLabel(e)}
                  </div>
                ))}
              </div>
            );
          })}

          <div className="playhead" style={{ left: currentTime * PX_PER_SEC }} />
        </div>
      </div>
    </div>
  );
}
