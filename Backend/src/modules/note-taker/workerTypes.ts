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
});

export type DiagramDetail = z.infer<typeof DiagramDetailSchema>;

/**
 * Exact output shape defined by Prompts/Notes-Prompt.txt.
 */
export const WorkerConceptBlockSchema = z.object({
  topic: z.string().min(1),
  cue: z.string().min(1),
  notes: z.array(WorkerNoteBulletSchema).default([]),
  diagram_present: z.boolean().default(false),
  diagram_description: z.string().nullable().default(null),
  key_terms: z.array(z.string()).default([]),
  diagram_detail: DiagramDetailSchema.nullable().optional(),
});

export type WorkerConceptBlock = z.infer<typeof WorkerConceptBlockSchema>;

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
