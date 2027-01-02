export type TemplateId = 'cornell' | 'outline' | 'concept-map-sidebar';

export interface TemplateMetadata {
  id: TemplateId;
  name: string;
  description: string;
  best_for: string;
  page_size: 'A4' | 'Letter';
}

export interface NoteLink {
  concept_id: string;
  relation: string;
  citation_ts: string;
  target_page?: number;
  verification_confidence?: number;
}

export interface PageHeading {
  heading: string;
  type: 'new_topic' | 'continuation' | 'elaboration' | 'correction';
  content_markdown: string;
  section_kind?: string;
  callout?: string | null;
  links: NoteLink[];
  supersedes: {
    target: string;
    target_kind: 'concept' | 'page';
    reason: string;
  } | null;
  citation_ts?: string;
}

export interface PageNote {
  page_number: number;
  headings: PageHeading[];
  timestamp_range: [number, number];
}

export interface ConceptIndexEntry {
  concept_id: string;
  title: string;
  description: string;
  keywords: string[];
  tags: string[];
  first_page: number;
  importance: number;
  status: 'active' | 'superseded';
  superseded_by: string | null;
  linked_concepts: string[];
  evolution_log: Array<{ page: number; change: string }>;
}

export interface CorrectionRecord {
  page_number: number;
  cue_phrase: string;
  reparandum_span: string;
  repair_span: string;
  supersedes: string;
  resolution: string;
  reason: string;
}

export interface StrippedCitationLog {
  page_number: number;
  heading: string;
  target: string;
  relation: string;
  confidence: number;
  reason: string;
}

export interface DriftReport {
  checkpoint_after_page: number;
  page_range: [number, number];
  checked_at: string;
  findings: Array<{
    kind: string;
    description: string;
    transcript_excerpt: string;
    suggested_fix: string;
  }>;
  status: 'clean' | 'drift_corrected';
}

export interface RenderDocument {
  title: string;
  metadata: {
    duration_min: number;
    page_count: number;
    date: string;
    course: string;
    timestamp_confidence?: 'high' | 'low';
  };
  sections: Array<{
    heading: string;
    type:
      | 'definition'
      | 'history'
      | 'behavior'
      | 'example'
      | 'procedure'
      | 'aside'
      | 'correction'
      | 'continuation';
    content_markdown: string;
    citation?: string | null;
    callout?: string | null;
  }>;
  glossary: Array<{ term: string; definition: string; first_seen: string }>;
  revision_notes: Array<{ note: string; visible: boolean }>;
}

export interface ExportRecord {
  lecture_slug: string;
  version: number;
  file: string;
  template_id: TemplateId;
  heuristic_template_id: TemplateId;
  source_render_doc_hash: string;
  size_bytes: number;
  page_count_rendered: number;
  exported_at: string;
  cached: boolean;
  download_url: string;
  storage_mode?: StorageMode;
  storage_path?: string;
  storage_url?: string;
  qa_report: {
    passed: boolean;
    page_count_rendered: number;
    issues: Array<{ check: string; severity: string; message: string }>;
  };
}

export interface StoredLecture {
  id: string;
  video_id: string;
  title: string;
  course: string;
  date: string;
  duration_seconds: number;
  timestamp_confidence: 'high' | 'low';
  timestamp_warnings: string[];
  transcript_source: string;
  provider_mode: string;
  created_at: string;
  page_notes: PageNote[];
  concepts: ConceptIndexEntry[];
  corrections: CorrectionRecord[];
  stripped_citations: StrippedCitationLog[];
  drift_reports: DriftReport[];
  cost_summary: {
    total_llm_calls: number;
    max_llm_calls: number;
    total_estimated_cost_usd: number;
    by_stage: Array<{ stage: string; calls: number; estimated_tokens: number; estimated_cost_usd: number }>;
  };
  render_document: RenderDocument;
  exports: ExportRecord[];
}

export interface LectureSummary {
  id: string;
  video_id?: string;
  title: string;
  course: string;
  date: string;
  duration_seconds: number;
  page_count: number;
  concept_count: number;
  correction_count: number;
  export_count: number;
  transcript_source: string;
  created_at: string;
}

export interface PreviewResponse {
  selection: {
    template_id: TemplateId;
    heuristic_template_id: TemplateId;
    heuristic_reason: string;
    overridden_by_user: boolean;
    type_counts: Record<string, number>;
  };
  stats: {
    section_count: number;
    glossary_count: number;
    estimated_pages: number;
  };
  html: string;
}

export interface HealthResponse {
  ok: boolean;
  database: string;
  auth?: string;
  llm_mode: string;
  templates: TemplateId[];
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  created_at: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export type PipelineJobStatus = 'queued' | 'running' | 'paused' | 'failed' | 'completed';

export interface PipelineJobSummary {
  job_id: string;
  video_id: string;
  title: string;
  course: string;
  status: PipelineJobStatus;
  total_pages: number;
  last_committed_page: number;
  transcript_source: string;
  lecture_id: string | null;
  last_error: {
    page: number;
    stage: string;
    code?: number;
    message: string;
    at: string;
  } | null;
  created_at: string;
  updated_at: string;
}

export type ByokProviderId = 'openrouter' | 'gemini' | 'openai';

export interface ByokModelOption {
  id: string;
  label: string;
  note?: string;
}

export interface ByokProviderPreset {
  id: ByokProviderId;
  name: string;
  baseUrl: string;
  keyPrefixHint: string;
  docsUrl: string;
  models: ByokModelOption[];
}

export interface PublicByokSettings {
  provider: ByokProviderId;
  model: string;
  isCustomModel: boolean;
  keyPreview: string;
  updated_at: string;
}

export interface LocalByokConfig {
  provider: ByokProviderId;
  model: string;
  isCustomModel: boolean;
  apiKey: string;
  updated_at: string;
}

export interface ByokTestResult {
  ok: boolean;
  provider: ByokProviderId;
  model: string;
  latency_ms: number;
  status_code?: number;
  error?: string;
}

export type StorageMode = 'local' | 'database' | 'supabase';

export interface PublicStorageSettings {
  mode: StorageMode;
  supabase: {
    projectUrl: string;
    bucket: string;
    folderPrefix: string;
    isPublic: boolean;
    keyPreview: string;
  } | null;
  updated_at: string;
}

export interface SupabaseTestResult {
  ok: boolean;
  projectUrl: string;
  bucket: string;
  latency_ms: number;
  status_code?: number;
  error?: string;
}
