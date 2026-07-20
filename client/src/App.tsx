import { useEffect, useState } from 'react';
import type { Project } from '@motion/shared';
import { api } from './api';
import { useApp } from './store';
import { NewProject } from './screens/NewProject';
import { TranscriptCheck } from './screens/TranscriptCheck';
import { Editor } from './screens/Editor';

export function App() {
  const { project, setProject, error, setError } = useApp();
  const [loading, setLoading] = useState(false);

  // טעינת פרויקט לפי hash (#/project/<id>) — מאפשר רענון בלי לאבד מצב
  useEffect(() => {
    const loadFromHash = async () => {
      const m = window.location.hash.match(/#\/project\/([\w-]+)/);
      if (!m) {
        setProject(null);
        return;
      }
      setLoading(true);
      try {
        setProject(await api.getProject(m[1]));
      } catch {
        window.location.hash = '';
        setProject(null);
      } finally {
        setLoading(false);
      }
    };
    loadFromHash();
    window.addEventListener('hashchange', loadFromHash);
    return () => window.removeEventListener('hashchange', loadFromHash);
  }, [setProject]);

  const openProject = (p: Project) => {
    useApp.setState({ project: p, selectedEventId: null, chatMessages: [], currentTime: 0 });
    window.location.hash = `#/project/${p.id}`;
  };

  const goHome = () => {
    window.location.hash = '';
    useApp.setState({ project: null, selectedEventId: null, chatMessages: [] });
  };

  let screen: JSX.Element;
  if (loading) {
    screen = <div className="empty-hint">טוען פרויקט…</div>;
  } else if (!project) {
    screen = <NewProject onOpen={openProject} />;
  } else if (project.status === 'new' || project.status === 'transcribing') {
    screen = <NewProject onOpen={openProject} existing={project} />;
  } else if (project.status === 'transcript_review') {
    screen = <TranscriptCheck />;
  } else {
    screen = <Editor />;
  }

  const statusLabel =
    project?.status === 'transcript_review'
      ? 'מסך 2 · בדיקת תמלול'
      : project?.status === 'editing'
        ? 'מסך 3 · עורך'
        : 'מסך 1 · פרויקט חדש';

  return (
    <div className="screen">
      <div className="topbar">
        <h1>
          <span className="brand">PELEG</span> Motion AI
        </h1>
        <span className="status-chip">{statusLabel}</span>
        {project && <span style={{ fontSize: 13, color: 'var(--text-dim)' }}>{project.name}</span>}
        <div className="spacer" />
        {project && <button onClick={goHome}>כל הפרויקטים</button>}
      </div>
      {error && (
        <div className="error-banner">
          <span>{error}</span>
          <button className="small" onClick={() => setError(null)}>
            סגור
          </button>
        </div>
      )}
      {screen}
    </div>
  );
}
