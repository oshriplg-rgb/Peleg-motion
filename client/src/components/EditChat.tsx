import { useEffect, useRef, useState } from 'react';
import type { Scope } from '@motion/shared';
import { api } from '../api';
import { useApp } from '../store';

const SCOPES: { value: Scope; label: string }[] = [
  { value: 'current', label: 'האלמנט הנבחר' },
  { value: 'time_range', label: 'סביב הזמן הנוכחי' },
  { value: 'similar', label: 'כל הדומים' },
  { value: 'project', label: 'כל הפרויקט' },
];

/**
 * Edit Chat — כל פקודה הופכת לפעולה מובנית:
 * ניסוח → סיכום (מה ישתנה, כמה אירועים, מקומי/גלובלי) → אישור →
 * יישום + אימות מול ה-State → רק אז הודעת הצלחה.
 */
export function EditChat() {
  const {
    project,
    selectedEventId,
    currentTime,
    chatScope,
    setChatScope,
    chatMessages,
    pushChat,
    setProject,
  } = useApp();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chatMessages]);

  if (!project) return null;

  const send = async () => {
    const message = input.trim();
    if (!message || busy) return;
    setInput('');
    pushChat({ role: 'user', text: message });
    setBusy(true);
    try {
      const res = await api.chat(project.id, {
        message,
        selectedId: selectedEventId ?? undefined,
        scope: chatScope,
        timeRange:
          chatScope === 'time_range'
            ? { start: Math.max(0, currentTime - 2), end: currentTime + 2 }
            : undefined,
        currentTime,
      });
      if (!res.understood || res.noTargets || !res.pendingOpId || !res.summary) {
        pushChat({ role: 'system', text: res.reply ?? 'לא הבנתי את הבקשה.', kind: 'error' });
        return;
      }
      setPending(res.pendingOpId);
      pushChat({
        role: 'system',
        kind: 'summary',
        text: res.summary.text,
        pendingOpId: res.pendingOpId,
      });
    } catch (e) {
      pushChat({ role: 'system', text: (e as Error).message, kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (pendingOpId: string) => {
    setBusy(true);
    setPending(null);
    try {
      const res = await api.confirmChat(project.id, pendingOpId);
      setProject(res.project);
      useApp.setState({ lastAffectedIds: res.affectedIds });
      pushChat({ role: 'system', text: res.reply, kind: 'success' });
    } catch (e) {
      pushChat({ role: 'system', text: `הפעולה נכשלה: ${(e as Error).message}`, kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (pendingOpId: string) => {
    setPending(null);
    api.cancelChat(project.id, pendingOpId).catch(() => {});
    pushChat({ role: 'system', text: 'הפעולה בוטלה — שום דבר לא השתנה.', kind: 'info' });
  };

  return (
    <div className="chat-panel">
      <div style={{ padding: '12px 12px 0' }}>
        <h3>Edit Chat</h3>
      </div>
      <div className="chat-messages" ref={listRef}>
        {chatMessages.length === 0 && (
          <div className="empty-hint">
            בקשו שינוי בשפה חופשית:
            <br />
            ״תשנה את הצבע לכחול״
            <br />
            ״תזיז את הכתובית למעלה״
            <br />
            ״תדגיש את המילה כסף״
            <br />
            ״תגדיל את כל הכתוביות״
          </div>
        )}
        {chatMessages.map((m) => (
          <div key={m.id} className={`chat-msg ${m.role} ${m.kind ?? ''}`}>
            {m.text}
            {m.kind === 'summary' && m.pendingOpId === pending && (
              <div className="chat-confirm-actions">
                <button className="small primary" onClick={() => confirm(m.pendingOpId!)}>
                  אישור — בצע
                </button>
                <button className="small" onClick={() => cancel(m.pendingOpId!)}>
                  ביטול
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="chat-input-area">
        <div className="chat-scopes">
          {SCOPES.map((s) => (
            <button
              key={s.value}
              className={`scope-chip ${chatScope === s.value ? 'active' : ''}`}
              onClick={() => setChatScope(s.value)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="chat-input-row">
          <input
            value={input}
            placeholder="מה לשנות?"
            disabled={busy}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && send()}
          />
          <button className="primary" onClick={send} disabled={busy || !input.trim()}>
            שלח
          </button>
        </div>
      </div>
    </div>
  );
}
