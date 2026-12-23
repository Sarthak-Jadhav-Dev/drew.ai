import type {
  ExportRecord,
  HealthResponse,
  LectureSummary,
  PreviewResponse,
  RenderDocument,
  StoredLecture,
  TemplateId,
  TemplateMetadata,
} from './types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  health: () => requestJson<HealthResponse>('/api/health'),
  templates: () => requestJson<{ templates: TemplateMetadata[] }>('/api/templates'),
  listLectures: () => requestJson<{ lectures: LectureSummary[] }>('/api/lectures'),
  getLecture: (id: string) => requestJson<StoredLecture>(`/api/lectures/${encodeURIComponent(id)}`),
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
  ingestYouTube: (body: { url: string; title?: string; course?: string; model?: string }) =>
    requestJson<StoredLecture>('/api/transcripts/youtube', {
      method: 'POST',
      body: JSON.stringify({ ...body, runNoteTaker: true }),
    }),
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
