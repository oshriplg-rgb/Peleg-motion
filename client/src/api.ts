import type {
  EditOperation,
  OperationSummary,
  Project,
  Scope,
  VerificationReport,
} from '@motion/shared';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: init?.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `שגיאת שרת (${res.status})`);
  }
  return data as T;
}

export interface Capabilities {
  transcriptionProviders: string[];
  chatLlm: boolean;
  ffmpeg: boolean;
}

export interface OpResponse {
  project: Project;
  affectedIds: string[];
  verification: VerificationReport;
}

export interface ChatResponse {
  understood: boolean;
  reply?: string;
  noTargets?: boolean;
  pendingOpId?: string;
  op?: EditOperation;
  summary?: OperationSummary;
}

export interface ConfirmResponse extends OpResponse {
  reply: string;
}

export const api = {
  capabilities: () => request<Capabilities>('/api/capabilities'),
  listProjects: () => request<Project[]>('/api/projects'),
  getProject: (id: string) => request<Project>(`/api/projects/${id}`),
  deleteProject: (id: string) =>
    request<{ deleted: boolean }>(`/api/projects/${id}`, { method: 'DELETE' }),

  createProject: (form: FormData) =>
    request<Project>('/api/projects', { method: 'POST', body: form }),

  updateVideoMeta: (id: string, meta: { duration: number; width: number; height: number }) =>
    request<Project>(`/api/projects/${id}/video-meta`, {
      method: 'PATCH',
      body: JSON.stringify(meta),
    }),

  transcribe: (id: string, provider?: string) =>
    request<Project>(`/api/projects/${id}/transcribe`, {
      method: 'POST',
      body: JSON.stringify({ provider }),
    }),

  segmentText: (id: string, segmentId: string, text: string) =>
    request<Project>(`/api/projects/${id}/transcript/segment-text`, {
      method: 'POST',
      body: JSON.stringify({ segmentId, text }),
    }),
  mergeSegment: (id: string, segmentId: string) =>
    request<Project>(`/api/projects/${id}/transcript/merge`, {
      method: 'POST',
      body: JSON.stringify({ segmentId }),
    }),
  splitSegment: (id: string, segmentId: string, wordIndex: number) =>
    request<Project>(`/api/projects/${id}/transcript/split`, {
      method: 'POST',
      body: JSON.stringify({ segmentId, wordIndex }),
    }),
  nudgeTiming: (id: string, segmentId: string, startDelta: number, endDelta: number) =>
    request<Project>(`/api/projects/${id}/transcript/timing`, {
      method: 'POST',
      body: JSON.stringify({ segmentId, startDelta, endDelta }),
    }),
  resegment: (id: string, maxWordsPerLine: number, maxLines: number) =>
    request<Project>(`/api/projects/${id}/transcript/resegment`, {
      method: 'POST',
      body: JSON.stringify({ maxWordsPerLine, maxLines }),
    }),
  approveTranscript: (id: string) =>
    request<Project>(`/api/projects/${id}/transcript/approve`, { method: 'POST' }),

  applyOp: (id: string, op: EditOperation, selectedId?: string) =>
    request<OpResponse>(`/api/projects/${id}/ops`, {
      method: 'POST',
      body: JSON.stringify({ op, selectedId }),
    }),

  chat: (
    id: string,
    payload: {
      message: string;
      selectedId?: string;
      scope: Scope;
      timeRange?: { start: number; end: number };
      currentTime?: number;
    },
  ) =>
    request<ChatResponse>(`/api/projects/${id}/chat`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  confirmChat: (id: string, pendingOpId: string) =>
    request<ConfirmResponse>(`/api/projects/${id}/chat/confirm`, {
      method: 'POST',
      body: JSON.stringify({ pendingOpId }),
    }),
  cancelChat: (id: string, pendingOpId: string) =>
    request<{ cancelled: boolean }>(`/api/projects/${id}/chat/cancel`, {
      method: 'POST',
      body: JSON.stringify({ pendingOpId }),
    }),

  undo: (id: string) =>
    request<{ project: Project }>(`/api/projects/${id}/undo`, { method: 'POST' }),
  redo: (id: string) =>
    request<{ project: Project }>(`/api/projects/${id}/redo`, { method: 'POST' }),

  exportProject: (id: string) =>
    request<{ assUrl: string; mp4Url: string | null; note?: string }>(
      `/api/projects/${id}/export`,
      { method: 'POST' },
    ),
};
