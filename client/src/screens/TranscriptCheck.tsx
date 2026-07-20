import { useRef, useState } from 'react';
import { useApp } from '../store';
import { api } from '../api';

function fmt(t: number): string {
  const m = Math.floor(t / 60);
  const s = (t % 60).toFixed(1);
  return `${String(m).padStart(2, '0')}:${s.padStart(4, '0')}`;
}

/**
 * מסך 2 — בדיקת תמלול לפני עריכה.
 * "אסור להתחיל לבנות עריכה מלאה על בסיס תמלול שגוי" (מסמך המסירה, סעיף 4).
 */
export function TranscriptCheck() {
  const { project, setProject, setError } = useApp();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [activeSeg, setActiveSeg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  if (!project?.transcript) return <div className="empty-hint">אין תמלול.</div>;
  const { transcript } = project;

  const run = async (fn: () => Promise<typeof project>) => {
    setBusy(true);
    try {
      setProject(await fn());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const seek = (t: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = t;
      videoRef.current.play().catch(() => {});
    }
  };

  const commitText = (segId: string) => {
    const draft = drafts[segId];
    const seg = transcript.segments.find((s) => s.id === segId);
    if (draft === undefined || !seg) return;
    const current = seg.words.map((w) => w.text).join(' ');
    if (draft.trim() === current || draft.trim() === '') return;
    run(() => api.segmentText(project.id, segId, draft.trim()));
  };

  return (
    <div className="transcript-screen">
      <div className="transcript-video">
        <video
          ref={videoRef}
          src={project.video?.url}
          controls
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            api
              .updateVideoMeta(project.id, {
                duration: v.duration,
                width: v.videoWidth,
                height: v.videoHeight,
              })
              .catch(() => {});
          }}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            const seg = transcript.segments.find((s) => t >= s.start && t <= s.end);
            if (seg && seg.id !== activeSeg) setActiveSeg(seg.id);
          }}
        />
      </div>

      <div className="transcript-panel">
        <div className="transcript-toolbar">
          <strong style={{ fontSize: 14 }}>בדיקת תמלול</strong>
          <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>
            {transcript.segments.length} משפטים · {transcript.provider}
          </span>
          <div style={{ flex: 1 }} />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            מילים בשורה
            <select
              value={project.settings.maxWordsPerLine}
              disabled={busy}
              onChange={(e) =>
                run(() =>
                  api.resegment(project.id, Number(e.target.value), project.settings.maxLines),
                )
              }
            >
              {[2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            שורות
            <select
              value={project.settings.maxLines}
              disabled={busy}
              onChange={(e) =>
                run(() =>
                  api.resegment(project.id, project.settings.maxWordsPerLine, Number(e.target.value)),
                )
              }
            >
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="transcript-list">
          {transcript.segments.map((seg, i) => {
            const text = drafts[seg.id] ?? seg.words.map((w) => w.text).join(' ');
            return (
              <div
                key={seg.id}
                className={`segment-card ${activeSeg === seg.id ? 'active' : ''}`}
                onClick={() => {
                  setActiveSeg(seg.id);
                  seek(seg.start);
                }}
              >
                <div className="times">
                  <span>{fmt(seg.start)} → {fmt(seg.end)}</span>
                  <button
                    className="small"
                    disabled={busy}
                    title="הקדמת התחלה ב-0.1s"
                    onClick={(e) => {
                      e.stopPropagation();
                      run(() => api.nudgeTiming(project.id, seg.id, -0.1, 0));
                    }}
                  >
                    −0.1
                  </button>
                  <button
                    className="small"
                    disabled={busy}
                    title="איחור התחלה ב-0.1s"
                    onClick={(e) => {
                      e.stopPropagation();
                      run(() => api.nudgeTiming(project.id, seg.id, 0.1, 0));
                    }}
                  >
                    +0.1
                  </button>
                </div>
                <textarea
                  value={text}
                  dir="rtl"
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setDrafts((d) => ({ ...d, [seg.id]: e.target.value }))}
                  onBlur={() => commitText(seg.id)}
                />
                <div className="seg-actions">
                  {i < transcript.segments.length - 1 && (
                    <button
                      className="small"
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation();
                        run(() => api.mergeSegment(project.id, seg.id));
                      }}
                    >
                      איחוד עם הבא ↓
                    </button>
                  )}
                  {seg.words.length > 1 && (
                    <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                      פיצול — לחצו על מילה:
                    </span>
                  )}
                </div>
                {seg.words.length > 1 && (
                  <div className="segment-words">
                    {seg.words.slice(0, -1).map((w, wi) => (
                      <span
                        key={wi}
                        className="w"
                        title={`פיצול אחרי "${w.text}"`}
                        onClick={(e) => {
                          e.stopPropagation();
                          run(() => api.splitSegment(project.id, seg.id, wi));
                        }}
                      >
                        {w.text} ✂
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="approve-bar">
          <button
            className="primary"
            style={{ flex: 1 }}
            disabled={busy}
            onClick={() => run(() => api.approveTranscript(project.id))}
          >
            התמלול תקין — בנה תוכנית עריכה ←
          </button>
        </div>
      </div>
    </div>
  );
}
