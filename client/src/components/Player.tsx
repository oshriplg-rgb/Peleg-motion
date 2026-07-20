import { useEffect, useRef, useState } from 'react';
import type { SubtitleEvent, ZoomEvent } from '@motion/shared';
import { splitToLines } from '@motion/shared';
import { useApp } from '../store';
import { api } from '../api';

/**
 * הנגן + שכבת הכתוביות החיה.
 * ה-Preview מחושב בזמן אמת מה-Project State — כל שינוי (צ׳אט/Properties/גרירה)
 * נראה מיידית, בלי שום רנדר.
 */
export function Player() {
  const { project, currentTime, setTime, setPlaying, selectedEventId, select, applyOp, setError } =
    useApp();
  const videoRef = useRef<HTMLVideoElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number>(0);
  const [frameSize, setFrameSize] = useState({ w: 0, h: 0 });
  const [drag, setDrag] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    curX: number;
    curY: number;
  } | null>(null);

  // סנכרון זמן חלק עם rAF (timeupdate גס מדי לקריוקי)
  useEffect(() => {
    const tick = () => {
      const v = videoRef.current;
      if (v) setTime(v.currentTime);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [setTime]);

  // מעקב אחרי גודל הפריים לחישוב סקייל פונטים
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const obs = new ResizeObserver(() => {
      setFrameSize({ w: el.clientWidth, h: el.clientHeight });
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [project?.video?.url]);

  // Seek חיצוני (מהטיימליין) — מסונכרן דרך אירוע מותאם
  useEffect(() => {
    const onSeek = (e: Event) => {
      const t = (e as CustomEvent<number>).detail;
      if (videoRef.current) videoRef.current.currentTime = t;
    };
    window.addEventListener('motion:seek', onSeek);
    return () => window.removeEventListener('motion:seek', onSeek);
  }, []);

  if (!project?.video) return <div className="empty-hint">אין סרטון.</div>;

  const scale = frameSize.w > 0 ? frameSize.w / 1080 : 0.3;

  const activeSubs = project.events.filter(
    (e): e is SubtitleEvent =>
      e.type === 'subtitle' && currentTime >= e.startTime && currentTime <= e.endTime,
  );
  const activeZoom = project.events.find(
    (e): e is ZoomEvent =>
      e.type === 'zoom' && currentTime >= e.startTime && currentTime <= e.endTime,
  );

  const onPointerDown = (ev: React.PointerEvent, sub: SubtitleEvent) => {
    ev.preventDefault();
    select(sub.id);
    setDrag({
      id: sub.id,
      startX: ev.clientX,
      startY: ev.clientY,
      origX: sub.position.x,
      origY: sub.position.y,
      curX: sub.position.x,
      curY: sub.position.y,
    });
  };

  const onPointerMove = (ev: React.PointerEvent) => {
    if (!drag || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    const dx = ((ev.clientX - drag.startX) / rect.width) * 100;
    const dy = ((ev.clientY - drag.startY) / rect.height) * 100;
    setDrag({
      ...drag,
      curX: Math.min(100, Math.max(0, drag.origX + dx)),
      curY: Math.min(100, Math.max(0, drag.origY + dy)),
    });
  };

  const onPointerUp = async () => {
    if (!drag) return;
    const { id, curX, curY, origX, origY } = drag;
    setDrag(null);
    if (Math.abs(curX - origX) < 0.5 && Math.abs(curY - origY) < 0.5) return;
    try {
      // גם גרירה עוברת דרך מנוע הפעולות — נרשמת בהיסטוריה ומאומתת
      await applyOp({
        operation: 'update_position',
        target: { scope: 'current', eventId: id },
        changes: { x: Math.round(curX * 10) / 10, y: Math.round(curY * 10) / 10 },
      });
    } catch {
      /* השגיאה כבר ב-store.error */
    }
  };

  return (
    <div className="player-area" onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
      <div className="player-frame" ref={frameRef} onClick={() => select(null)}>
        <div
          className="zoom-wrap"
          style={
            activeZoom
              ? {
                  transform: `scale(${activeZoom.scale})`,
                  transformOrigin: `${activeZoom.origin.x}% ${activeZoom.origin.y}%`,
                }
              : { transform: 'scale(1)' }
          }
        >
          <video
            ref={videoRef}
            src={project.video.url}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (!project.video?.duration) {
                api
                  .updateVideoMeta(project.id, {
                    duration: v.duration,
                    width: v.videoWidth,
                    height: v.videoHeight,
                  })
                  .then((p) => useApp.setState({ project: p }))
                  .catch(() => setError('עדכון נתוני וידאו נכשל'));
              }
            }}
            onClick={(e) => {
              e.stopPropagation();
              const v = e.currentTarget;
              if (v.paused) v.play();
              else v.pause();
            }}
          />
        </div>

        <div className="subtitle-overlay">
          {activeSubs.map((sub) => (
            <SubtitleBox
              key={sub.id}
              sub={sub}
              time={currentTime}
              scale={scale}
              selected={selectedEventId === sub.id}
              dragPos={drag?.id === sub.id ? { x: drag.curX, y: drag.curY } : null}
              onPointerDown={(e) => onPointerDown(e, sub)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function SubtitleBox({
  sub,
  time,
  scale,
  selected,
  dragPos,
  onPointerDown,
}: {
  sub: SubtitleEvent;
  time: number;
  scale: number;
  selected: boolean;
  dragPos: { x: number; y: number } | null;
  onPointerDown: (e: React.PointerEvent) => void;
}) {
  const pos = dragPos ?? sub.position;
  const wordsPerLine = Math.ceil(sub.words.length / Math.max(1, sub.maxLines));
  const lines = splitToLines(sub.words, wordsPerLine, sub.maxLines);

  const animClass =
    sub.animation.in === 'word-pop'
      ? 'anim-word-pop'
      : sub.animation.in === 'fade'
        ? 'anim-fade'
        : sub.animation.in === 'slide-up'
          ? 'anim-slide-up'
          : '';

  const fontSize = sub.style.fontSize * scale;
  const stroke = sub.style.strokeWidth
    ? `${(sub.style.strokeWidth * scale).toFixed(1)}px ${sub.style.strokeColor ?? '#000'}`
    : undefined;

  let wordIdx = 0;
  return (
    <div
      className={`subtitle-box ${animClass} ${selected ? 'selected' : ''}`}
      style={{
        left: `${pos.x}%`,
        top: `${pos.y}%`,
        fontFamily: `'${sub.style.fontFamily}', 'Heebo', sans-serif`,
        fontSize,
        fontWeight: sub.style.bold ? 800 : 500,
        color: sub.style.color,
        backgroundColor: sub.style.backgroundColor,
        padding: sub.style.backgroundColor ? `${4 * scale}px ${14 * scale}px` : undefined,
        borderRadius: sub.style.backgroundColor ? 8 * scale : undefined,
        ['--anim-dur' as string]: `${sub.animation.duration}s`,
        WebkitTextStroke: stroke,
        paintOrder: 'stroke fill',
      }}
      onPointerDown={onPointerDown}
      onClick={(e) => e.stopPropagation()}
    >
      {lines.map((line, li) => (
        <span className="line" key={li}>
          {line.map((_, wi) => {
            const w = sub.words[wordIdx++];
            const isActive = time >= w.start && (sub.animation.in === 'karaoke' ? time <= w.end : true);
            const highlighted = w.emphasis || (sub.animation.in === 'karaoke' && isActive);
            const popDelay =
              sub.animation.in === 'word-pop'
                ? Math.max(0, w.start - sub.startTime)
                : 0;
            // במצב word-pop מילים מופיעות לפי התזמון האמיתי שלהן
            const hidden = sub.animation.in === 'word-pop' && time < w.start - 0.05;
            return (
              <span
                key={wi}
                className="word"
                style={{
                  color: highlighted ? sub.style.highlightColor : undefined,
                  transform: w.emphasis ? 'scale(1.08)' : undefined,
                  opacity: hidden ? 0 : 1,
                  animationDelay: popDelay ? `${0}s` : undefined,
                }}
              >
                {w.text}
                {wi < line.length - 1 ? ' ' : ''}
              </span>
            );
          })}
        </span>
      ))}
    </div>
  );
}
