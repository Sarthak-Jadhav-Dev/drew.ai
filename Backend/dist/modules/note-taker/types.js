import { z } from 'zod';
/**
 * Input contract (Section 4 of Module 1 PRD).
 */
export const RawTranscriptSegmentSchema = z.object({
    start: z.number().finite().nonnegative().optional(),
    duration: z.number().finite().nonnegative().optional(),
    text: z.string(),
});
export const LectureInputSchema = z.object({
    video_id: z.string().min(1),
    title: z.string().min(1),
    course: z.string().optional(),
    date: z.string().optional(),
    transcript: z.array(RawTranscriptSegmentSchema).min(1),
});
/**
 * Stage 0: Normalized sentence unit.
 */
export const SentenceUnitSchema = z.object({
    index: z.number().int().nonnegative(),
    text: z.string().min(1),
    start_ts: z.number().finite().nonnegative(),
    end_ts: z.number().finite().nonnegative(),
});
/**
 * Stage 1: Dynamic Segmentation ("Pages").
 */
export const LecturePageSchema = z.object({
    page_number: z.number().int().positive(),
    start_ts: z.number().finite().nonnegative(),
    end_ts: z.number().finite().nonnegative(),
    raw_text: z.string(),
    sentence_units: z.array(SentenceUnitSchema),
    boundary_confidence: z.number().min(0).max(1),
    boundary_reason: z.enum(['topic_change', 'hard_ceiling', 'end_of_lecture']),
});
/**
 * Stage 2: Correction Pre-Scan.
 */
export const CorrectionCandidateSchema = z.object({
    type: z.literal('correction_candidate'),
    cue_phrase: z.string(),
    reparandum_span: z.string(),
    repair_span: z.string(),
    sentence_index: z.number().int().nonnegative(),
    start_ts: z.number().finite().nonnegative(),
});
/**
 * Stage 4 / Stage 6: Page Note schema.
 */
export const HeadingTypeSchema = z.enum([
    'new_topic',
    'continuation',
    'elaboration',
    'correction',
]);
export const NoteLinkSchema = z.object({
    concept_id: z.string().min(1),
    relation: z.enum(['elaborates', 'references', 'supersedes', 'builds_on']),
    citation_ts: z.string(),
    target_page: z.number().int().positive().optional(),
    verification_confidence: z.number().min(0).max(1).optional(),
});
export const SupersessionProposalSchema = z.object({
    target: z.string().min(1),
    target_kind: z.enum(['concept', 'page']),
    reason: z.string().min(1),
    cue_phrase: z.string().optional(),
    reparandum_span: z.string().optional(),
    repair_span: z.string().optional(),
});
export const SectionKindSchema = z.enum([
    'definition',
    'history',
    'behavior',
    'example',
    'procedure',
    'aside',
    'correction',
    'continuation',
]);
export const PageHeadingSchema = z.object({
    heading: z.string().min(1),
    type: HeadingTypeSchema,
    content_markdown: z.string().min(1),
    section_kind: SectionKindSchema.optional(),
    callout: z.string().nullable().optional(),
    links: z.array(NoteLinkSchema).default([]),
    supersedes: SupersessionProposalSchema.nullable().default(null),
    citation_ts: z.string().optional(),
});
export const ProposedConceptSchema = z.object({
    title: z.string().min(1),
    description: z.string().min(1),
    keywords: z.array(z.string()).default([]),
    tags: z.array(z.string()).default([]),
    importance: z.number().min(0).max(1).default(0.5),
    evolves_concept_id: z.string().nullable().optional(),
    evolution_change: z.string().nullable().optional(),
    linked_concepts: z.array(z.string()).default([]),
});
export const PageNoteSchema = z.object({
    page_number: z.number().int().positive(),
    headings: z.array(PageHeadingSchema).min(1),
    timestamp_range: z.tuple([z.number().finite().nonnegative(), z.number().finite().nonnegative()]),
    proposed_concepts: z.array(ProposedConceptSchema).optional(),
});
/**
 * Shared Render Document Contract (Module 2 Section 4).
 * Module 1 Export Compiler emits strictly this shape.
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
export const RenderDocumentSchema = z.object({
    title: z.string().min(1),
    metadata: z.object({
        duration_min: z.number().finite().nonnegative(),
        page_count: z.number().int().positive(),
        date: z.string().min(1),
        course: z.string().min(1),
        timestamp_confidence: z.enum(['high', 'low']).optional(),
    }),
    sections: z
        .array(z.object({
        heading: z.string().min(1),
        type: RenderSectionTypeSchema,
        content_markdown: z.string().min(1),
        citation: z.string().nullable().optional(),
        callout: z.string().nullable().optional(),
    }))
        .min(1),
    glossary: z
        .array(z.object({
        term: z.string().min(1),
        definition: z.string().min(1),
        first_seen: z.string().min(1),
    }))
        .default([]),
    revision_notes: z
        .array(z.object({
        note: z.string().min(1),
        visible: z.boolean(),
    }))
        .default([]),
});
export const DEFAULT_CORRECTION_CUES = [
    'actually',
    'i mean',
    'to correct what i said',
    'scratch that',
    'let me rephrase',
    'sorry, i meant',
    'sorry i meant',
    'what i meant to say',
    'correction',
    'wait no',
];
export const DEFAULT_NOTE_TAKER_CONFIG = {
    minPageSeconds: 90,
    targetCeilingSeconds: 480, // 8 minutes (auto-scaled to 600s for >60 min lectures)
    hardCeilingSeconds: 600, // 10 minutes (auto-scaled to 720s for >60 min lectures)
    boundaryAutoSplitCohesion: 0.25,
    boundaryAutoContinueCohesion: 0.55,
    conceptSimilarityThreshold: 0.72,
    topKConcepts: 4,
    topKPages: 2,
    citationConfidenceThreshold: 0.55,
    citationAutoAcceptThreshold: 0.65,
    citationAutoRejectThreshold: 0.12,
    checkpointEveryPages: 6,
    workerConcurrency: 6,
    driftOverlapThreshold: 0.25,
    enableEnrichment: false,
    maxLlmCalls: 150,
    maxVerificationRetries: 2,
    correctionCues: DEFAULT_CORRECTION_CUES,
};
//# sourceMappingURL=types.js.map