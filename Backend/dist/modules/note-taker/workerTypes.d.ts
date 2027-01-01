import { z } from 'zod';
import type { CorrectionCandidate } from './types.js';
/**
 * Single bullet inside a worker concept block (either plain string or object with uncertain flag).
 */
export declare const WorkerNoteBulletSchema: z.ZodUnion<[z.ZodString, z.ZodObject<{
    text: z.ZodString;
    uncertain: z.ZodOptional<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    text: string;
    uncertain?: boolean | undefined;
}, {
    text: string;
    uncertain?: boolean | undefined;
}>]>;
export type WorkerNoteBullet = z.infer<typeof WorkerNoteBulletSchema>;
export declare const DiagramDetailSchema: z.ZodObject<{
    diagram_description: z.ZodString;
    elements: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    flow: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    caption: z.ZodOptional<z.ZodString>;
    mermaid_code: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    diagram_description: string;
    elements: string[];
    flow: string[];
    caption?: string | undefined;
    mermaid_code?: string | null | undefined;
}, {
    diagram_description: string;
    elements?: string[] | undefined;
    flow?: string[] | undefined;
    caption?: string | undefined;
    mermaid_code?: string | null | undefined;
}>;
export type DiagramDetail = z.infer<typeof DiagramDetailSchema>;
/**
 * Strip markdown fences and validate basic Mermaid diagram header.
 */
export declare function sanitizeMermaidCode(raw?: string | null): string | null;
/**
 * Build a safe, deterministic Mermaid flowchart when the LLM omits mermaid_code
 * or when running in offline/deterministic mode.
 */
export declare function buildFallbackMermaidCode(detail: {
    diagram_description: string;
    elements?: string[];
    flow?: string[];
}): string | null;
/**
 * Exact output shape defined by Prompts/Notes-Prompt.txt.
 */
export declare const WorkerConceptBlockSchema: z.ZodObject<{
    topic: z.ZodString;
    cue: z.ZodString;
    notes: z.ZodDefault<z.ZodArray<z.ZodUnion<[z.ZodString, z.ZodObject<{
        text: z.ZodString;
        uncertain: z.ZodOptional<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        text: string;
        uncertain?: boolean | undefined;
    }, {
        text: string;
        uncertain?: boolean | undefined;
    }>]>, "many">>;
    diagram_present: z.ZodDefault<z.ZodBoolean>;
    diagram_description: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    key_terms: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    diagram_detail: z.ZodOptional<z.ZodNullable<z.ZodObject<{
        diagram_description: z.ZodString;
        elements: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
        flow: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
        caption: z.ZodOptional<z.ZodString>;
        mermaid_code: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    }, "strip", z.ZodTypeAny, {
        diagram_description: string;
        elements: string[];
        flow: string[];
        caption?: string | undefined;
        mermaid_code?: string | null | undefined;
    }, {
        diagram_description: string;
        elements?: string[] | undefined;
        flow?: string[] | undefined;
        caption?: string | undefined;
        mermaid_code?: string | null | undefined;
    }>>>;
}, "strip", z.ZodTypeAny, {
    diagram_description: string | null;
    topic: string;
    cue: string;
    notes: (string | {
        text: string;
        uncertain?: boolean | undefined;
    })[];
    diagram_present: boolean;
    key_terms: string[];
    diagram_detail?: {
        diagram_description: string;
        elements: string[];
        flow: string[];
        caption?: string | undefined;
        mermaid_code?: string | null | undefined;
    } | null | undefined;
}, {
    topic: string;
    cue: string;
    diagram_description?: string | null | undefined;
    notes?: (string | {
        text: string;
        uncertain?: boolean | undefined;
    })[] | undefined;
    diagram_present?: boolean | undefined;
    key_terms?: string[] | undefined;
    diagram_detail?: {
        diagram_description: string;
        elements?: string[] | undefined;
        flow?: string[] | undefined;
        caption?: string | undefined;
        mermaid_code?: string | null | undefined;
    } | null | undefined;
}>;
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
export declare function bulletToString(b: WorkerNoteBullet): string;
