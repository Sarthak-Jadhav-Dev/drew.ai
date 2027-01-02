import type {
  AuthResponse,
  AuthUser,
  ByokProviderId,
  ByokProviderPreset,
  ByokTestResult,
  ExportRecord,
  HealthResponse,
  LectureSummary,
  LocalByokConfig,
  PipelineJobSummary,
  PreviewResponse,
  PublicByokSettings,
  PublicStorageSettings,
  RenderDocument,
  StorageMode,
  StoredLecture,
  SupabaseTestResult,
  TemplateId,
  TemplateMetadata,
} from './types';

const TOKEN_STORAGE_KEY = 'drew_auth_token';
const LOCAL_BYOK_KEY = 'drew_byok_config';

/**
 * Optional backend origin for production deployments (e.g. https://drew-backend-latest.onrender.com).
 * Leave empty locally so Vite's dev proxy forwards `/api` -> `http://localhost:5000`.
 */
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '') ?? '';

function resolveApiUrl(url: string): string {
  if (!API_BASE) return url;
  if (/^https?:\/\//i.test(url)) return url;
  return `${API_BASE}${url.startsWith('/') ? url : `/${url}`}`;
}

export function getLocalByok(): LocalByokConfig | null {
  try {
    const raw = localStorage.getItem(LOCAL_BYOK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalByokConfig;
    if (parsed?.provider && parsed?.model && parsed?.apiKey) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function setLocalByok(config: LocalByokConfig | null): void {
  try {
    if (config) {
      localStorage.setItem(LOCAL_BYOK_KEY, JSON.stringify(config));
    } else {
      localStorage.removeItem(LOCAL_BYOK_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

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
  const fullUrl = resolveApiUrl(url);
  const token = getStoredToken();
  if (!token) return fullUrl;
  const sep = fullUrl.includes('?') ? '&' : '?';
  return `${fullUrl}${sep}token=${encodeURIComponent(token)}`;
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

  const res = await fetch(resolveApiUrl(url), {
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
  resumeJob: (jobId: string) => {
    const byok = getLocalByok();
    return requestJson<{ job: PipelineJobSummary; lecture: StoredLecture }>(
      `/api/pipeline/jobs/${encodeURIComponent(jobId)}/resume`,
      {
        method: 'POST',
        body: JSON.stringify(byok ? { byok: { provider: byok.provider, apiKey: byok.apiKey, model: byok.model } } : {}),
      }
    );
  },
  deleteJob: (jobId: string) =>
    requestJson<{ ok: boolean }>(`/api/pipeline/jobs/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
    }),

  // BYOK (Bring Your Own Key)
  byokProviders: () => requestJson<{ providers: ByokProviderPreset[] }>('/api/byok/providers'),
  getByokSettings: () =>
    requestJson<{ settings: PublicByokSettings | null; has_server_key: boolean }>('/api/byok/settings'),
  testByok: (body: { provider: ByokProviderId; model: string; apiKey?: string }) =>
    requestJson<ByokTestResult>('/api/byok/test', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  saveByokSettings: (body: { provider: ByokProviderId; model: string; apiKey: string }) =>
    requestJson<{ ok: boolean; settings: PublicByokSettings }>('/api/byok/settings', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteByokSettings: () =>
    requestJson<{ ok: boolean; settings: null }>('/api/byok/settings', {
      method: 'DELETE',
    }),

  // BYOS (Bring Your Own Storage: Local / Database / Supabase)
  getStorageSettings: () =>
    requestJson<{ settings: PublicStorageSettings }>('/api/byos/settings'),
  testSupabaseStorage: (body: {
    projectUrl: string;
    bucket: string;
    apiKey?: string;
    folderPrefix?: string;
    isPublic?: boolean;
  }) =>
    requestJson<SupabaseTestResult>('/api/byos/test', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  saveStorageSettings: (body: {
    mode: StorageMode;
    supabase?: {
      projectUrl: string;
      bucket: string;
      apiKey?: string;
      folderPrefix?: string;
      isPublic?: boolean;
    };
  }) =>
    requestJson<{ ok: boolean; settings: PublicStorageSettings }>('/api/byos/settings', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteStorageSettings: () =>
    requestJson<{ ok: boolean; settings: PublicStorageSettings }>('/api/byos/settings', {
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
  }) => {
    const byok = getLocalByok();
    return requestJson<{
      lecture: StoredLecture;
      preview: Pick<PreviewResponse, 'selection' | 'stats'>;
      export: ExportRecord | null;
      export_error?: string | null;
    }>('/api/pipeline/run', {
      method: 'POST',
      body: JSON.stringify(
        byok
          ? { ...body, byok: { provider: byok.provider, apiKey: byok.apiKey, model: byok.model } }
          : body
      ),
    });
  },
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
