import type {
  AuthResponse,
  AuthUser,
  ExportRecord,
  HealthResponse,
  LectureSummary,
  PipelineJobSummary,
  PreviewResponse,
  RenderDocument,
  StoredLecture,
  TemplateId,
  TemplateMetadata,
} from './types';

const TOKEN_STORAGE_KEY = 'drew_auth_token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Append JWT query parameter for direct browser PDF links (protected by requireAuth).
 */
export function withAuthTokenUrl(url: string): string {
  const token = getStoredToken();
  if (!token) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}token=${encodeURIComponent(token)}`;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    ...init,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token && !url.startsWith('/api/auth/login')) {
      setStoredToken(null);
      window.dispatchEvent(new Event('drew:unauthorized'));
    }
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  // Public
  health: () => requestJson<HealthResponse>('/api/health'),
  templates: () => requestJson<{ templates: TemplateMetadata[] }>('/api/templates'),

  // Authentication (MongoDB + JWT)
  register: (body: { name: string; email: string; password: string }) =>
    requestJson<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  login: (body: { email: string; password: string }) =>
    requestJson<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  me: () => requestJson<{ user: AuthUser }>('/api/auth/me'),
  logout: () =>
    requestJson<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  // Protected Pipeline & Lecture endpoints
  listLectures: () => requestJson<{ lectures: LectureSummary[] }>('/api/lectures'),
  getLecture: (id: string) => requestJson<StoredLecture>(`/api/lectures/${encodeURIComponent(id)}`),
  listJobs: () => requestJson<{ jobs: PipelineJobSummary[] }>('/api/pipeline/jobs'),
  resumeJob: (jobId: string) =>
    requestJson<{ job: PipelineJobSummary; lecture: StoredLecture }>(
      `/api/pipeline/jobs/${encodeURIComponent(jobId)}/resume`,
      { method: 'POST' }
    ),
  deleteJob: (jobId: string) =>
    requestJson<{ ok: boolean }>(`/api/pipeline/jobs/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
    }),
  runSampleNoteTaker: () =>
    requestJson<StoredLecture>('/api/note-taker/run', {
      method: 'POST',
      body: JSON.stringify({ useSample: true }),
    }),
  runJsonNoteTaker: (payload: unknown) =>
    requestJson<StoredLecture>('/api/note-taker/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  checkCaptions: (url: string) =>
    requestJson<{
      has_captions: boolean;
      video_id: string;
      language?: string;
      segment_count?: number;
      duration_seconds?: number;
      reason?: string;
    }>('/api/transcripts/check', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),
  ingestYouTube: (body: { url: string; title?: string; course?: string; model?: string }) =>
    requestJson<StoredLecture>('/api/transcripts/youtube', {
      method: 'POST',
      body: JSON.stringify({ ...body, runNoteTaker: true }),
    }),
  runFullPipeline: (body: {
    youtubeUrl?: string;
    useSample?: boolean;
    title?: string;
    course?: string;
    template_id?: TemplateId;
    exportPdf?: boolean;
  }) =>
    requestJson<{
      lecture: StoredLecture;
      preview: Pick<PreviewResponse, 'selection' | 'stats'>;
      export: ExportRecord | null;
      export_error?: string | null;
    }>(
      '/api/pipeline/run',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  preview: (params: { lectureId?: string; render_document?: RenderDocument; template_id?: TemplateId }) =>
    requestJson<PreviewResponse>('/api/renderer/preview', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  exportPdf: (params: {
    lectureId?: string;
    render_document?: RenderDocument;
    template_id?: TemplateId;
    skip_cache?: boolean;
  }) =>
    requestJson<ExportRecord>('/api/renderer/export', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
};
