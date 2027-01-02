import { z } from 'zod';

/**
 * Module 2 Input Contract: the Render Document.
 * Strictly validated with NO silent coercion (rejects malformed payloads with exact field paths).
 */
export const RenderSectionTypeSchema = z.enum([
  'definition',
  'history',
  'behavior',
  'example',
  'procedure',
  'aside',
  'correction',
  'continuation',
]);

export type RenderSectionType = z.infer<typeof RenderSectionTypeSchema>;

export const RenderSectionSchema = z.object({
  heading: z.string().trim().min(1, 'heading is required'),
  type: RenderSectionTypeSchema,
  content_markdown: z.string().trim().min(1, 'content_markdown is required'),
  citation: z.string().nullable().optional(),
  callout: z.string().nullable().optional(),
});

export const RenderGlossaryItemSchema = z.object({
  term: z.string().trim().min(1, 'term is required'),
  definition: z.string().trim().min(1, 'definition is required'),
  first_seen: z.string().trim().min(1, 'first_seen is required'),
});

export const RenderRevisionNoteSchema = z.object({
  note: z.string().trim().min(1, 'note is required'),
  visible: z.boolean(),
});

export const RenderDocumentSchema = z.object({
  title: z.string().trim().min(1, 'title is required'),
  metadata: z.object({
    duration_min: z.number().finite().positive('duration_min must be a positive number'),
    page_count: z.number().int().positive('page_count must be a positive integer'),
    date: z.string().trim().min(1, 'date is required'),
    course: z.string().trim().min(1, 'course is required'),
    timestamp_confidence: z.enum(['high', 'low']).optional(),
  }),
  sections: z.array(RenderSectionSchema).min(1, 'sections must contain at least one section'),
  glossary: z.array(RenderGlossaryItemSchema).optional().default([]),
  revision_notes: z.array(RenderRevisionNoteSchema).optional().default([]),
});

export type RenderDocument = z.infer<typeof RenderDocumentSchema>;

/**
 * Fixed v1 Template Library IDs.
 */
export const TemplateIdSchema = z.enum(['cornell', 'outline', 'concept-map-sidebar']);
export type TemplateId = z.infer<typeof TemplateIdSchema>;

export interface TemplateMetadata {
  id: TemplateId;
  name: string;
  description: string;
  best_for: string;
  page_size: 'A4' | 'Letter';
}

export interface StageASelectionResult {
  template_id: TemplateId;
  heuristic_template_id: TemplateId;
  heuristic_reason: string;
  overridden_by_user: boolean;
  type_counts: Record<RenderSectionType, number>;
  document: RenderDocument;
}

/**
 * Module 2 Internal: TemplateContext (Stage B output / Stage C input).
 */
export interface TocEntry {
  heading: string;
  anchor: string;
  type: RenderSectionType;
  citation: string | null;
  page_estimate: number;
}

export interface RenderedSection {
  anchor: string;
  index: number;
  heading: string;
  type: RenderSectionType;
  type_label: string;
  html: string;
  citation: string | null;
  citation_anchor: string | null;
  callout: string | null;
  has_callout: boolean;
  is_definition: boolean;
  is_example: boolean;
  is_aside: boolean;
  is_correction: boolean;
  is_continuation: boolean;
}

export interface SortedGlossaryEntry {
  term: string;
  anchor: string;
  definition_html: string;
  first_seen: string;
}

export interface CornellNoteEntry {
  anchor: string;
  circled_num: string;
  heading: string;
  cue: string;
  type: RenderSectionType;
  type_label: string;
  citation: string | null;
  citation_anchor: string | null;
  callout: string | null;
  has_callout: boolean;
  bullets: Array<{
    text_html: string;
    is_uncertain: boolean;
  }>;
  adv_dis_lines: Array<{
    kind: 'adv' | 'dis';
    text_html: string;
  }>;
  has_adv_dis: boolean;
  diagram_descriptions: string[];
  mermaid_diagrams: Array<{
    code: string;
    caption?: string;
  }>;
  has_mermaid: boolean;
  has_diagram: boolean;
  fallback_html: string;
  has_structured_bullets: boolean;
}

export interface CornellPageGroup {
  page_number: number;
  circled_page: string;
  entries: CornellNoteEntry[];
  summary_topics: string;
  is_last: boolean;
}

export interface TemplateContext {
  template_id: TemplateId;
  title: string;
  metadata: RenderDocument['metadata'];
  toc: TocEntry[];
  rendered_sections: RenderedSection[];
  cornell_pages: CornellPageGroup[];
  glossary_sorted: SortedGlossaryEntry[];
  has_glossary: boolean;
  visible_revision_notes: string[];
  has_visible_revision_notes: boolean;
  stats: {
    section_count: number;
    glossary_count: number;
    estimated_pages: number;
    type_counts: Record<RenderSectionType, number>;
  };
}

/**
 * Stage D: Layout QA Validation Report.
 */
export interface LayoutQAIssue {
  check: 'orphaned_heading' | 'clipped_block' | 'sidebar_overlap' | 'toc_integrity';
  severity: 'error';
  message: string;
}

export interface LayoutQAReport {
  passed: boolean;
  page_count_rendered: number;
  issues: LayoutQAIssue[];
  checked_at: string;
}

/**
 * Stage E: Versioned Export Record.
 */
export interface ExportRecord {
  lecture_slug: string;
  version: number;
  file: string;
  file_path: string;
  meta_file: string;
  template_id: TemplateId;
  heuristic_template_id: TemplateId;
  source_render_doc_hash: string;
  size_bytes: number;
  page_count_rendered: number;
  exported_at: string;
  cached: boolean;
  storage_mode?: 'local' | 'database' | 'supabase';
  storage_path?: string;
  storage_url?: string;
  qa_report: LayoutQAReport;
}

export class RenderValidationError extends Error {
  constructor(
    message: string,
    public readonly issues: Array<{ field: string; message: string }>
  ) {
    super(message);
    this.name = 'RenderValidationError';
  }
}

export class LayoutQAError extends Error {
  constructor(
    message: string,
    public readonly report: LayoutQAReport
  ) {
    super(message);
    this.name = 'LayoutQAError';
  }
}
