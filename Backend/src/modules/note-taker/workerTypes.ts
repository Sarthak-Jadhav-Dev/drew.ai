import { z } from 'zod';
import type { CorrectionCandidate } from './types.js';

/**
 * Single bullet inside a worker concept block (either plain string or object with uncertain flag).
 */
export const WorkerNoteBulletSchema = z.union([
  z.string(),
  z.object({
    text: z.string(),
    uncertain: z.boolean().optional(),
  }),
]);

export type WorkerNoteBullet = z.infer<typeof WorkerNoteBulletSchema>;

export const DiagramDetailSchema = z.object({
  diagram_description: z.string(),
  elements: z.array(z.string()).default([]),
  flow: z.array(z.string()).default([]),
  caption: z.string().optional(),
  mermaid_code: z.string().nullable().optional(),
});

export type DiagramDetail = z.infer<typeof DiagramDetailSchema>;

/**
 * Strip markdown fences and validate basic Mermaid diagram header.
 */
export function sanitizeMermaidCode(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/^```(?:mermaid)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .replace(/\\n/g, '\n')
    .trim();
  if (!cleaned) return null;
  const validHeader = /^(flowchart|graph|sequenceDiagram|stateDiagram|classDiagram|erDiagram|mindmap|timeline|pie)\b/i;
  return validHeader.test(cleaned) ? cleaned : null;
}

/**
 * Build a safe, deterministic Mermaid flowchart when the LLM omits mermaid_code
 * or when running in offline/deterministic mode.
 */
export function buildFallbackMermaidCode(detail: {
  diagram_description: string;
  elements?: string[];
  flow?: string[];
}): string | null {
  const esc = (s: string) =>
    s
      .replace(/["`<>]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 42);

  const flow = (detail.flow ?? []).map(esc).filter(Boolean).slice(0, 6);
  if (flow.length >= 2) {
    const lines = ['flowchart LR'];
    for (let i = 0; i < flow.length; i++) {
      lines.push(`  N${i}["${flow[i]}"]`);
      if (i > 0) lines.push(`  N${i - 1} --> N${i}`);
    }
    return lines.join('\n');
  }

  const elements = (detail.elements ?? []).map(esc).filter(Boolean).slice(0, 6);
  if (elements.length >= 2) {
    const root = esc(detail.diagram_description) || 'Diagram';
    const lines = ['flowchart TD', `  ROOT["${root}"]`];
    for (let i = 0; i < elements.length; i++) {
      lines.push(`  E${i}["${elements[i]}"]`);
      lines.push(`  ROOT --> E${i}`);
    }
    return lines.join('\n');
  }

  return null;
}

/**
 * Block-type labels enforced during core generation (Step 1D).
 */
export const WorkerBlockTypeSchema = z.enum([
  'definition',
  'history',
  'behavior',
  'example',
  'procedure',
  'correction',
  'aside',
  'continuation',
]);

export type WorkerBlockType = z.infer<typeof WorkerBlockTypeSchema>;

/**
 * Exact output shape for a concept block produced by a core generation worker.
 */
export const WorkerConceptBlockSchema = z.object({
  topic: z.string().min(1),
  cue: z.string().min(1),
  block_type: WorkerBlockTypeSchema.optional(),
  notes: z.array(WorkerNoteBulletSchema).default([]),
  diagram_present: z.boolean().default(false),
  diagram_description: z.string().nullable().default(null),
  key_terms: z.array(z.string()).default([]),
  diagram_detail: DiagramDetailSchema.nullable().optional(),
});

export type WorkerConceptBlock = z.infer<typeof WorkerConceptBlockSchema>;

/**
 * Additive enrichment suggestion emitted by Step 2 (optional post-pass).
 * Never mutates core block text, headings, or classification.
 */
export interface EnrichmentSuggestion {
  block_index: number;
  tip?: string | null;
  pitfall?: string | null;
  mermaid_code?: string | null;
  diagram_caption?: string | null;
}

export interface EnrichmentBlockInput {
  block_index: number;
  heading: string;
  block_type: WorkerBlockType;
  content_markdown: string;
  has_mermaid: boolean;
}

export interface ConceptHintItem {
  term: string;
  cue: string;
  first_page: number;
}

export interface PreparedPageContext {
  page_number: number;
  page_index: number;
  bridge_context: string;
  concept_index_hits: ConceptHintItem[];
  diagram_cue_flag: boolean;
  correction_hints: CorrectionCandidate[];
}

export interface WorkerPageOutput {
  page_number: number;
  blocks: WorkerConceptBlock[];
  diagram_enriched: boolean;
}

export interface FlaggedConflict {
  conflict_id: string;
  term: string;
  page_a: number;
  topic_a: string;
  notes_a: string[];
  page_b: number;
  topic_b: string;
  notes_b: string[];
  reason: string;
}

export interface ConflictResolution {
  conflict_id: string;
  action: 'merge' | 'supersede' | 'keep_both';
  winning_topic: string;
  reason: string;
  merged_note?: string;
}

export function bulletToString(b: WorkerNoteBullet): string {
  if (typeof b === 'string') return b.trim();
  const suffix = b.uncertain ? ' [uncertain]' : '';
  return `${b.text.trim()}${suffix}`;
}
