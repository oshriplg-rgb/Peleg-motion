import { useEffect, useRef, useState } from 'react';
import type { Project } from '@motion/shared';
import { api, type Capabilities } from '../api';
import { useApp } from '../store';

export function NewProject({
  onOpen,
  existing,
}: {
  onOpen: (p: Project) => void;
  existing?: Project;
}) {
  const { setError } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [language, setLanguage] = useState('he');
  const [format, setFormat] = useState('9:16');
  const [editingLevel, setEditingLevel] = useState('balanced');
  const [provider, setProvider] = useState<string>('');
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [busy, setBusy] = useState<string | null>(
    existing?.status === 'transcribing' ? 'מתמלל…' : null,
  );
  const [projects, setProjects] = useState<Project[]>([]);
  const [drag, setDrag] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.capabilities().then((c) => {
      setCaps(c);
      setProvider(c.transcriptionProviders[0] ?? 'mock');
    }).catch(() => {});
    api.listProjects().then(setProjects).catch(() => {});
  }, []);

  const start = async () => {
    if (!file && !existing) return;
    setBusy('מעלה סרטון…');
    try {
      let project = existing;
      if (!project) {
        const form = new FormData();
        form.append('video', file!);
        form.append('name', name || file!.name.replace(/\.\w+$/, ''));
        form.append('language', language);
        form.append('format', format);
        form.append('editingLevel', editingLevel);
        project = await api.createProject(form);
      }
      setBusy('מנתח ומתמלל… (זה יכול לקחת דקה)');
      const transcribed = await api.transcribe(project.id, provider || undefined);
      onOpen(transcribed);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  return (
    <div className="new-project">
      <div>
        <div className="new-project-card">
          <h2>פרויקט חדש</h2>

          {!existing && (
            <div
              className={`dropzone ${drag ? 'drag' : ''}`}
              onClick={() => fileInput.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                const f = e.dataTransfer.files[0];
                if (f) setFile(f);
              }}
            >
              {file ? (
                <span className="filename">{file.name}</span>
              ) : (
                <>
                  גררו לכאן קובץ וידאו או לחצו לבחירה
                  <br />
                  <small>MP4 / MOV / WebM</small>
                </>
              )}
              <input
                ref={fileInput}
                type="file"
                accept="video/*"
                hidden
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </div>
          )}

          {!existing && (
            <div className="field">
              <label>שם הפרויקט</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="למשל: סרטון טיפים לאינסטגרם"
              />
            </div>
          )}

          <div className="field-row">
            <div className="field">
              <label>שפה</label>
              <select value={language} onChange={(e) => setLanguage(e.target.value)} disabled={!!existing}>
                <option value="he">עברית</option>
                <option value="en">English</option>
              </select>
            </div>
            <div className="field">
              <label>פורמט</label>
              <select value={format} onChange={(e) => setFormat(e.target.value)} disabled={!!existing}>
                <option value="9:16">9:16 (רילס / טיקטוק)</option>
                <option value="16:9">16:9 (יוטיוב)</option>
                <option value="1:1">1:1</option>
                <option value="4:5">4:5</option>
              </select>
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label>רמת עריכה</label>
              <select
                value={editingLevel}
                onChange={(e) => setEditingLevel(e.target.value)}
                disabled={!!existing}
              >
                <option value="minimal">מינימלית — כתוביות נקיות</option>
                <option value="balanced">מאוזנת — כתוביות + הדגשות</option>
                <option value="dynamic">דינמית — כולל זומים</option>
              </select>
            </div>
            <div className="field">
              <label>שיטת תמלול</label>
              <select value={provider} onChange={(e) => setProvider(e.target.value)}>
                {(caps?.transcriptionProviders ?? ['mock']).map((p) => (
                  <option key={p} value={p}>
                    {p === 'openai-whisper' ? 'Whisper (מומלץ)' : 'דמו (ללא API)'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {provider === 'mock' && (
            <div style={{ fontSize: 12, color: 'var(--warn)' }}>
              ⚠ מצב דמו: יופק תמלול לדוגמה, לא תמלול אמיתי של הסרטון. הגדירו OPENAI_API_KEY
              בשרת לתמלול אמיתי.
            </div>
          )}

          <button className="primary" disabled={(!file && !existing) || !!busy} onClick={start}>
            {busy ?? 'נתח ובנה תוכנית עריכה ←'}
          </button>
        </div>

        {projects.length > 0 && !existing && (
          <div className="project-list">
            <label>פרויקטים קיימים</label>
            {projects.map((p) => (
              <div key={p.id} className="project-list-item" onClick={() => onOpen(p)}>
                <span>{p.name}</span>
                <span className="meta">
                  {p.status === 'editing'
                    ? 'בעריכה'
                    : p.status === 'transcript_review'
                      ? 'בבדיקת תמלול'
                      : 'חדש'}{' '}
                  · {new Date(p.createdAt).toLocaleDateString('he-IL')}
                </span>
                <div className="spacer" style={{ flex: 1 }} />
                <button
                  className="small danger"
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (!confirm(`למחוק את "${p.name}"?`)) return;
                    await api.deleteProject(p.id);
                    setProjects((list) => list.filter((x) => x.id !== p.id));
                  }}
                >
                  מחיקה
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
