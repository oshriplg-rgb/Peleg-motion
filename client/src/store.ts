import { create } from 'zustand';
import type { AnyEvent, EditOperation, Project, Scope } from '@motion/shared';
import { api } from './api';

export interface ChatMessage {
  id: string;
  role: 'user' | 'system';
  text: string;
  kind?: 'summary' | 'success' | 'error' | 'info';
  pendingOpId?: string;
}

interface AppState {
  project: Project | null;
  selectedEventId: string | null;
  currentTime: number;
  playing: boolean;
  chatScope: Scope;
  chatMessages: ChatMessage[];
  lastAffectedIds: string[];
  error: string | null;

  setProject: (p: Project | null) => void;
  select: (id: string | null) => void;
  setTime: (t: number) => void;
  setPlaying: (p: boolean) => void;
  setChatScope: (s: Scope) => void;
  pushChat: (m: Omit<ChatMessage, 'id'>) => void;
  setError: (e: string | null) => void;
  applyOp: (op: EditOperation) => Promise<void>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
}

let msgCounter = 0;

export const useApp = create<AppState>((set, get) => ({
  project: null,
  selectedEventId: null,
  currentTime: 0,
  playing: false,
  chatScope: 'current',
  chatMessages: [],
  lastAffectedIds: [],
  error: null,

  setProject: (project) => set({ project }),
  select: (selectedEventId) => set({ selectedEventId }),
  setTime: (currentTime) => set({ currentTime }),
  setPlaying: (playing) => set({ playing }),
  setChatScope: (chatScope) => set({ chatScope }),
  pushChat: (m) =>
    set((s) => ({ chatMessages: [...s.chatMessages, { ...m, id: `msg_${++msgCounter}` }] })),
  setError: (error) => set({ error }),

  applyOp: async (op) => {
    const { project, selectedEventId } = get();
    if (!project) return;
    try {
      const res = await api.applyOp(project.id, op, selectedEventId ?? undefined);
      set({ project: res.project, lastAffectedIds: res.affectedIds, error: null });
    } catch (e) {
      set({ error: (e as Error).message });
      throw e;
    }
  },

  undo: async () => {
    const { project } = get();
    if (!project) return;
    try {
      const res = await api.undo(project.id);
      set({ project: res.project, error: null });
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },

  redo: async () => {
    const { project } = get();
    if (!project) return;
    try {
      const res = await api.redo(project.id);
      set({ project: res.project, error: null });
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },
}));

export function selectedEvent(project: Project | null, id: string | null): AnyEvent | null {
  if (!project || !id) return null;
  return project.events.find((e) => e.id === id) ?? null;
}
