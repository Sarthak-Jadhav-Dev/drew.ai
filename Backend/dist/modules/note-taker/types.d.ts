import { z } from 'zod';
/**
 * Input contract (Section 4 of Module 1 PRD).
 */
export declare const RawTranscriptSegmentSchema: z.ZodObject<{
    start: z.ZodOptional<z.ZodNumber>;
    duration: z.ZodOptional<z.ZodNumber>;
    text: z.ZodString;
}, "strip", z.ZodTypeAny, {
    text: string;
    start?: number | undefined;
    duration?: number | undefined;
}, {
    text: string;
    start?: number | undefined;
    duration?: number | undefined;
}>;
export declare const LectureInputSchema: z.ZodObject<{
    video_id: z.ZodString;
    title: z.ZodString;
    course: z.ZodOptional<z.ZodString>;
    date: z.ZodOptional<z.ZodString>;
    transcript: z.ZodArray<z.ZodObject<{
        start: z.ZodOptional<z.ZodNumber>;
        duration: z.ZodOptional<z.ZodNumber>;
        text: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        text: string;
        start?: number | undefined;
        duration?: number | undefined;
    }, {
        text: string;
        start?: number | undefined;
        duration?: number | undefined;
    }>, "many">;
}, "strip", z.ZodTypeAny, {
    video_id: string;
    title: string;
    transcript: {
        text: string;
        start?: number | undefined;
        duration?: number | undefined;
    }[];
    course?: string | undefined;
    date?: string | undefined;
}, {
    video_id: string;
    title: string;
    transcript: {
        text: string;
        start?: number | undefined;
        duration?: number | undefined;
    }[];
    course?: string | undefined;
    date?: string | undefined;
}>;
export type RawTranscriptSegment = z.infer<typeof RawTranscriptSegmentSchema>;
export type LectureInput = z.infer<typeof LectureInputSchema>;
/**
 * Stage 0: Normalized sentence unit.
 */
export declare const SentenceUnitSchema: z.ZodObject<{
    index: z.ZodNumber;
    text: z.ZodString;
    start_ts: z.ZodNumber;
    end_ts: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    text: string;
    index: number;
    start_ts: number;
    end_ts: number;
}, {
    text: string;
    index: number;
    start_ts: number;
    end_ts: number;
}>;
export type SentenceUnit = z.infer<typeof SentenceUnitSchema>;
export type TimestampConfidence = 'high' | 'low';
export interface IngestedTranscript {
    video_id: string;
    title: string;
    course?: string;
    date?: string;
    sentences: SentenceUnit[];
    duration_seconds: number;
    timestamp_confidence: TimestampConfidence;
    timestamp_warnings: string[];
}
/**
 * Stage 1: Dynamic Segmentation ("Pages").
 */
export declare const LecturePageSchema: z.ZodObject<{
    page_number: z.ZodNumber;
    start_ts: z.ZodNumber;
    end_ts: z.ZodNumber;
    raw_text: z.ZodString;
    sentence_units: z.ZodArray<z.ZodObject<{
        index: z.ZodNumber;
        text: z.ZodString;
        start_ts: z.ZodNumber;
        end_ts: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        text: string;
        index: number;
        start_ts: number;
        end_ts: number;
    }, {
        text: string;
        index: number;
        start_ts: number;
        end_ts: number;
    }>, "many">;
    boundary_confidence: z.ZodNumber;
    boundary_reason: z.ZodEnum<["topic_change", "hard_ceiling", "end_of_lecture"]>;
}, "strip", z.ZodTypeAny, {
    start_ts: number;
    end_ts: number;
    page_number: number;
    raw_text: string;
    sentence_units: {
        text: string;
        index: number;
        start_ts: number;
        end_ts: number;
    }[];
    boundary_confidence: number;
    boundary_reason: "topic_change" | "hard_ceiling" | "end_of_lecture";
}, {
    start_ts: number;
    end_ts: number;
    page_number: number;
    raw_text: string;
    sentence_units: {
        text: string;
        index: number;
        start_ts: number;
        end_ts: number;
    }[];
    boundary_confidence: number;
    boundary_reason: "topic_change" | "hard_ceiling" | "end_of_lecture";
}>;
export type LecturePage = z.infer<typeof LecturePageSchema>;
export interface BoundaryEvaluationLog {
    candidate_sentence_index: number;
    timestamp_ts: number;
    cohesion_score: number;
    classifier_decision: 'topic_change' | 'continuation';
    classifier_confidence: number;
    accepted: boolean;
    reason: string;
}
/**
 * Stage 2: Correction Pre-Scan.
 */
export declare const CorrectionCandidateSchema: z.ZodObject<{
    type: z.ZodLiteral<"correction_candidate">;
    cue_phrase: z.ZodString;
    reparandum_span: z.ZodString;
    repair_span: z.ZodString;
    sentence_index: z.ZodNumber;
    start_ts: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    type: "correction_candidate";
    start_ts: number;
    cue_phrase: string;
    reparandum_span: string;
    repair_span: string;
    sentence_index: number;
}, {
    type: "correction_candidate";
    start_ts: number;
    cue_phrase: string;
    reparandum_span: string;
    repair_span: string;
    sentence_index: number;
}>;
export type CorrectionCandidate = z.infer<typeof CorrectionCandidateSchema>;
/**
 * Stage 4 / Stage 6: Page Note schema.
 */
export declare const HeadingTypeSchema: z.ZodEnum<["new_topic", "continuation", "elaboration", "correction"]>;
export type HeadingType = z.infer<typeof HeadingTypeSchema>;
export declare const NoteLinkSchema: z.ZodObject<{
    concept_id: z.ZodString;
    relation: z.ZodEnum<["elaborates", "references", "supersedes", "builds_on"]>;
    citation_ts: z.ZodString;
    target_page: z.ZodOptional<z.ZodNumber>;
    verification_confidence: z.ZodOptional<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    concept_id: string;
    relation: "elaborates" | "references" | "supersedes" | "builds_on";
    citation_ts: string;
    target_page?: number | undefined;
    verification_confidence?: number | undefined;
}, {
    concept_id: string;
    relation: "elaborates" | "references" | "supersedes" | "builds_on";
    citation_ts: string;
    target_page?: number | undefined;
    verification_confidence?: number | undefined;
}>;
export type NoteLink = z.infer<typeof NoteLinkSchema>;
export declare const SupersessionProposalSchema: z.ZodObject<{
    target: z.ZodString;
    target_kind: z.ZodEnum<["concept", "page"]>;
    reason: z.ZodString;
    cue_phrase: z.ZodOptional<z.ZodString>;
    reparandum_span: z.ZodOptional<z.ZodString>;
    repair_span: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    target: string;
    target_kind: "concept" | "page";
    reason: string;
    cue_phrase?: string | undefined;
    reparandum_span?: string | undefined;
    repair_span?: string | undefined;
}, {
    target: string;
    target_kind: "concept" | "page";
    reason: string;
    cue_phrase?: string | undefined;
    reparandum_span?: string | undefined;
    repair_span?: string | undefined;
}>;
export type SupersessionProposal = z.infer<typeof SupersessionProposalSchema>;
export declare const SectionKindSchema: z.ZodEnum<["definition", "history", "behavior", "example", "procedure", "aside", "correction", "continuation"]>;
export type SectionKind = z.infer<typeof SectionKindSchema>;
export declare const PageHeadingSchema: z.ZodObject<{
    heading: z.ZodString;
    type: z.ZodEnum<["new_topic", "continuation", "elaboration", "correction"]>;
    content_markdown: z.ZodString;
    section_kind: z.ZodOptional<z.ZodEnum<["definition", "history", "behavior", "example", "procedure", "aside", "correction", "continuation"]>>;
    callout: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    links: z.ZodDefault<z.ZodArray<z.ZodObject<{
        concept_id: z.ZodString;
        relation: z.ZodEnum<["elaborates", "references", "supersedes", "builds_on"]>;
        citation_ts: z.ZodString;
        target_page: z.ZodOptional<z.ZodNumber>;
        verification_confidence: z.ZodOptional<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        concept_id: string;
        relation: "elaborates" | "references" | "supersedes" | "builds_on";
        citation_ts: string;
        target_page?: number | undefined;
        verification_confidence?: number | undefined;
    }, {
        concept_id: string;
        relation: "elaborates" | "references" | "supersedes" | "builds_on";
        citation_ts: string;
        target_page?: number | undefined;
        verification_confidence?: number | undefined;
    }>, "many">>;
    supersedes: z.ZodDefault<z.ZodNullable<z.ZodObject<{
        target: z.ZodString;
        target_kind: z.ZodEnum<["concept", "page"]>;
        reason: z.ZodString;
        cue_phrase: z.ZodOptional<z.ZodString>;
        reparandum_span: z.ZodOptional<z.ZodString>;
        repair_span: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        target: string;
        target_kind: "concept" | "page";
        reason: string;
        cue_phrase?: string | undefined;
        reparandum_span?: string | undefined;
        repair_span?: string | undefined;
    }, {
        target: string;
        target_kind: "concept" | "page";
        reason: string;
        cue_phrase?: string | undefined;
        reparandum_span?: string | undefined;
        repair_span?: string | undefined;
    }>>>;
    citation_ts: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: "continuation" | "new_topic" | "elaboration" | "correction";
    supersedes: {
        target: string;
        target_kind: "concept" | "page";
        reason: string;
        cue_phrase?: string | undefined;
        reparandum_span?: string | undefined;
        repair_span?: string | undefined;
    } | null;
    heading: string;
    content_markdown: string;
    links: {
        concept_id: string;
        relation: "elaborates" | "references" | "supersedes" | "builds_on";
        citation_ts: string;
        target_page?: number | undefined;
        verification_confidence?: number | undefined;
    }[];
    citation_ts?: string | undefined;
    section_kind?: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside" | undefined;
    callout?: string | null | undefined;
}, {
    type: "continuation" | "new_topic" | "elaboration" | "correction";
    heading: string;
    content_markdown: string;
    supersedes?: {
        target: string;
        target_kind: "concept" | "page";
        reason: string;
        cue_phrase?: string | undefined;
        reparandum_span?: string | undefined;
        repair_span?: string | undefined;
    } | null | undefined;
    citation_ts?: string | undefined;
    section_kind?: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside" | undefined;
    callout?: string | null | undefined;
    links?: {
        concept_id: string;
        relation: "elaborates" | "references" | "supersedes" | "builds_on";
        citation_ts: string;
        target_page?: number | undefined;
        verification_confidence?: number | undefined;
    }[] | undefined;
}>;
export type PageHeading = z.infer<typeof PageHeadingSchema>;
export declare const ProposedConceptSchema: z.ZodObject<{
    title: z.ZodString;
    description: z.ZodString;
    keywords: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    tags: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    importance: z.ZodDefault<z.ZodNumber>;
    evolves_concept_id: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    evolution_change: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    linked_concepts: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
}, "strip", z.ZodTypeAny, {
    title: string;
    description: string;
    keywords: string[];
    tags: string[];
    importance: number;
    linked_concepts: string[];
    evolves_concept_id?: string | null | undefined;
    evolution_change?: string | null | undefined;
}, {
    title: string;
    description: string;
    keywords?: string[] | undefined;
    tags?: string[] | undefined;
    importance?: number | undefined;
    evolves_concept_id?: string | null | undefined;
    evolution_change?: string | null | undefined;
    linked_concepts?: string[] | undefined;
}>;
export type ProposedConcept = z.infer<typeof ProposedConceptSchema>;
export declare const PageNoteSchema: z.ZodObject<{
    page_number: z.ZodNumber;
    headings: z.ZodArray<z.ZodObject<{
        heading: z.ZodString;
        type: z.ZodEnum<["new_topic", "continuation", "elaboration", "correction"]>;
        content_markdown: z.ZodString;
        section_kind: z.ZodOptional<z.ZodEnum<["definition", "history", "behavior", "example", "procedure", "aside", "correction", "continuation"]>>;
        callout: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        links: z.ZodDefault<z.ZodArray<z.ZodObject<{
            concept_id: z.ZodString;
            relation: z.ZodEnum<["elaborates", "references", "supersedes", "builds_on"]>;
            citation_ts: z.ZodString;
            target_page: z.ZodOptional<z.ZodNumber>;
            verification_confidence: z.ZodOptional<z.ZodNumber>;
        }, "strip", z.ZodTypeAny, {
            concept_id: string;
            relation: "elaborates" | "references" | "supersedes" | "builds_on";
            citation_ts: string;
            target_page?: number | undefined;
            verification_confidence?: number | undefined;
        }, {
            concept_id: string;
            relation: "elaborates" | "references" | "supersedes" | "builds_on";
            citation_ts: string;
            target_page?: number | undefined;
            verification_confidence?: number | undefined;
        }>, "many">>;
        supersedes: z.ZodDefault<z.ZodNullable<z.ZodObject<{
            target: z.ZodString;
            target_kind: z.ZodEnum<["concept", "page"]>;
            reason: z.ZodString;
            cue_phrase: z.ZodOptional<z.ZodString>;
            reparandum_span: z.ZodOptional<z.ZodString>;
            repair_span: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            target: string;
            target_kind: "concept" | "page";
            reason: string;
            cue_phrase?: string | undefined;
            reparandum_span?: string | undefined;
            repair_span?: string | undefined;
        }, {
            target: string;
            target_kind: "concept" | "page";
            reason: string;
            cue_phrase?: string | undefined;
            reparandum_span?: string | undefined;
            repair_span?: string | undefined;
        }>>>;
        citation_ts: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "continuation" | "new_topic" | "elaboration" | "correction";
        supersedes: {
            target: string;
            target_kind: "concept" | "page";
            reason: string;
            cue_phrase?: string | undefined;
            reparandum_span?: string | undefined;
            repair_span?: string | undefined;
        } | null;
        heading: string;
        content_markdown: string;
        links: {
            concept_id: string;
            relation: "elaborates" | "references" | "supersedes" | "builds_on";
            citation_ts: string;
            target_page?: number | undefined;
            verification_confidence?: number | undefined;
        }[];
        citation_ts?: string | undefined;
        section_kind?: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside" | undefined;
        callout?: string | null | undefined;
    }, {
        type: "continuation" | "new_topic" | "elaboration" | "correction";
        heading: string;
        content_markdown: string;
        supersedes?: {
            target: string;
            target_kind: "concept" | "page";
            reason: string;
            cue_phrase?: string | undefined;
            reparandum_span?: string | undefined;
            repair_span?: string | undefined;
        } | null | undefined;
        citation_ts?: string | undefined;
        section_kind?: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside" | undefined;
        callout?: string | null | undefined;
        links?: {
            concept_id: string;
            relation: "elaborates" | "references" | "supersedes" | "builds_on";
            citation_ts: string;
            target_page?: number | undefined;
            verification_confidence?: number | undefined;
        }[] | undefined;
    }>, "many">;
    timestamp_range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    proposed_concepts: z.ZodOptional<z.ZodArray<z.ZodObject<{
        title: z.ZodString;
        description: z.ZodString;
        keywords: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
        tags: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
        importance: z.ZodDefault<z.ZodNumber>;
        evolves_concept_id: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        evolution_change: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        linked_concepts: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    }, "strip", z.ZodTypeAny, {
        title: string;
        description: string;
        keywords: string[];
        tags: string[];
        importance: number;
        linked_concepts: string[];
        evolves_concept_id?: string | null | undefined;
        evolution_change?: string | null | undefined;
    }, {
        title: string;
        description: string;
        keywords?: string[] | undefined;
        tags?: string[] | undefined;
        importance?: number | undefined;
        evolves_concept_id?: string | null | undefined;
        evolution_change?: string | null | undefined;
        linked_concepts?: string[] | undefined;
    }>, "many">>;
}, "strip", z.ZodTypeAny, {
    page_number: number;
    headings: {
        type: "continuation" | "new_topic" | "elaboration" | "correction";
        supersedes: {
            target: string;
            target_kind: "concept" | "page";
            reason: string;
            cue_phrase?: string | undefined;
            reparandum_span?: string | undefined;
            repair_span?: string | undefined;
        } | null;
        heading: string;
        content_markdown: string;
        links: {
            concept_id: string;
            relation: "elaborates" | "references" | "supersedes" | "builds_on";
            citation_ts: string;
            target_page?: number | undefined;
            verification_confidence?: number | undefined;
        }[];
        citation_ts?: string | undefined;
        section_kind?: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside" | undefined;
        callout?: string | null | undefined;
    }[];
    timestamp_range: [number, number];
    proposed_concepts?: {
        title: string;
        description: string;
        keywords: string[];
        tags: string[];
        importance: number;
        linked_concepts: string[];
        evolves_concept_id?: string | null | undefined;
        evolution_change?: string | null | undefined;
    }[] | undefined;
}, {
    page_number: number;
    headings: {
        type: "continuation" | "new_topic" | "elaboration" | "correction";
        heading: string;
        content_markdown: string;
        supersedes?: {
            target: string;
            target_kind: "concept" | "page";
            reason: string;
            cue_phrase?: string | undefined;
            reparandum_span?: string | undefined;
            repair_span?: string | undefined;
        } | null | undefined;
        citation_ts?: string | undefined;
        section_kind?: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside" | undefined;
        callout?: string | null | undefined;
        links?: {
            concept_id: string;
            relation: "elaborates" | "references" | "supersedes" | "builds_on";
            citation_ts: string;
            target_page?: number | undefined;
            verification_confidence?: number | undefined;
        }[] | undefined;
    }[];
    timestamp_range: [number, number];
    proposed_concepts?: {
        title: string;
        description: string;
        keywords?: string[] | undefined;
        tags?: string[] | undefined;
        importance?: number | undefined;
        evolves_concept_id?: string | null | undefined;
        evolution_change?: string | null | undefined;
        linked_concepts?: string[] | undefined;
    }[] | undefined;
}>;
export type PageNote = z.infer<typeof PageNoteSchema>;
/**
 * Concept Index (A-Mem-style atomic note).
 */
export interface ConceptEvolutionEntry {
    page: number;
    change: string;
}
export interface ConceptIndexEntry {
    concept_id: string;
    title: string;
    description: string;
    keywords: string[];
    tags: string[];
    embedding: number[];
    first_page: number;
    importance: number;
    status: 'active' | 'superseded';
    superseded_by: string | null;
    linked_concepts: string[];
    evolution_log: ConceptEvolutionEntry[];
}
export interface PageVectorEntry {
    page_number: number;
    start_ts: number;
    end_ts: number;
    text: string;
    embedding: number[];
}
/**
 * Correction & Audit Records.
 */
export interface CorrectionRecord {
    page_number: number;
    cue_phrase: string;
    reparandum_span: string;
    repair_span: string;
    supersedes: string;
    resolution: 'confirmed_by_llm' | 'confirmed_by_checkpoint' | 'rejected';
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
/**
 * Stage 3 Retrieval Context.
 */
export interface RetrievedConceptHit {
    concept: ConceptIndexEntry;
    similarity: number;
    recency_score: number;
    importance_score: number;
    blended_score: number;
}
export interface RetrievedPageHit {
    page_number: number;
    start_ts: number;
    end_ts: number;
    text: string;
    similarity: number;
}
export interface RetrievalContext {
    previous_page_note: PageNote | null;
    concept_hits: RetrievedConceptHit[];
    used_page_vector_fallback: boolean;
    page_hits: RetrievedPageHit[];
    top_concept_similarity: number;
}
/**
 * Stage 7 Checkpoint / Drift Report.
 */
export interface DriftFinding {
    page_range: [number, number];
    kind: 'omission' | 'contradiction' | 'formula_drift' | 'emphasis_missing';
    description: string;
    transcript_excerpt: string;
    suggested_fix: string;
    resolution_correction_index?: number;
}
export interface DriftReport {
    checkpoint_after_page: number;
    page_range: [number, number];
    checked_at: string;
    findings: DriftFinding[];
    status: 'clean' | 'drift_corrected';
}
/**
 * Shared Render Document Contract (Module 2 Section 4).
 * Module 1 Export Compiler emits strictly this shape.
 */
export declare const RenderSectionTypeSchema: z.ZodEnum<["definition", "history", "behavior", "example", "procedure", "aside", "correction", "continuation"]>;
export type RenderSectionType = z.infer<typeof RenderSectionTypeSchema>;
export declare const RenderDocumentSchema: z.ZodObject<{
    title: z.ZodString;
    metadata: z.ZodObject<{
        duration_min: z.ZodNumber;
        page_count: z.ZodNumber;
        date: z.ZodString;
        course: z.ZodString;
        timestamp_confidence: z.ZodOptional<z.ZodEnum<["high", "low"]>>;
    }, "strip", z.ZodTypeAny, {
        course: string;
        date: string;
        duration_min: number;
        page_count: number;
        timestamp_confidence?: "high" | "low" | undefined;
    }, {
        course: string;
        date: string;
        duration_min: number;
        page_count: number;
        timestamp_confidence?: "high" | "low" | undefined;
    }>;
    sections: z.ZodArray<z.ZodObject<{
        heading: z.ZodString;
        type: z.ZodEnum<["definition", "history", "behavior", "example", "procedure", "aside", "correction", "continuation"]>;
        content_markdown: z.ZodString;
        citation: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        callout: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    }, "strip", z.ZodTypeAny, {
        type: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside";
        heading: string;
        content_markdown: string;
        callout?: string | null | undefined;
        citation?: string | null | undefined;
    }, {
        type: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside";
        heading: string;
        content_markdown: string;
        callout?: string | null | undefined;
        citation?: string | null | undefined;
    }>, "many">;
    glossary: z.ZodDefault<z.ZodArray<z.ZodObject<{
        term: z.ZodString;
        definition: z.ZodString;
        first_seen: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        definition: string;
        term: string;
        first_seen: string;
    }, {
        definition: string;
        term: string;
        first_seen: string;
    }>, "many">>;
    revision_notes: z.ZodDefault<z.ZodArray<z.ZodObject<{
        note: z.ZodString;
        visible: z.ZodBoolean;
    }, "strip", z.ZodTypeAny, {
        note: string;
        visible: boolean;
    }, {
        note: string;
        visible: boolean;
    }>, "many">>;
}, "strip", z.ZodTypeAny, {
    title: string;
    metadata: {
        course: string;
        date: string;
        duration_min: number;
        page_count: number;
        timestamp_confidence?: "high" | "low" | undefined;
    };
    sections: {
        type: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside";
        heading: string;
        content_markdown: string;
        callout?: string | null | undefined;
        citation?: string | null | undefined;
    }[];
    glossary: {
        definition: string;
        term: string;
        first_seen: string;
    }[];
    revision_notes: {
        note: string;
        visible: boolean;
    }[];
}, {
    title: string;
    metadata: {
        course: string;
        date: string;
        duration_min: number;
        page_count: number;
        timestamp_confidence?: "high" | "low" | undefined;
    };
    sections: {
        type: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside";
        heading: string;
        content_markdown: string;
        callout?: string | null | undefined;
        citation?: string | null | undefined;
    }[];
    glossary?: {
        definition: string;
        term: string;
        first_seen: string;
    }[] | undefined;
    revision_notes?: {
        note: string;
        visible: boolean;
    }[] | undefined;
}>;
export type RenderDocument = z.infer<typeof RenderDocumentSchema>;
/**
 * Pipeline Configuration & Result.
 */
export interface NoteTakerConfig {
    minPageSeconds: number;
    targetCeilingSeconds: number;
    hardCeilingSeconds: number;
    boundaryAutoSplitCohesion: number;
    boundaryAutoContinueCohesion: number;
    conceptSimilarityThreshold: number;
    topKConcepts: number;
    topKPages: number;
    citationConfidenceThreshold: number;
    citationAutoAcceptThreshold: number;
    citationAutoRejectThreshold: number;
    checkpointEveryPages: number;
    workerConcurrency: number;
    driftOverlapThreshold: number;
    enableEnrichment: boolean;
    maxLlmCalls: number;
    maxVerificationRetries: number;
    correctionCues: string[];
}
export declare const DEFAULT_CORRECTION_CUES: string[];
export declare const DEFAULT_NOTE_TAKER_CONFIG: NoteTakerConfig;
export interface StageCostLog {
    stage: string;
    calls: number;
    estimated_tokens: number;
    cached_tokens?: number;
    estimated_cost_usd: number;
}
export interface NoteTakerResult {
    video_id: string;
    title: string;
    course: string;
    date: string;
    duration_seconds: number;
    timestamp_confidence: TimestampConfidence;
    timestamp_warnings: string[];
    provider_mode: 'openrouter_free' | 'openrouter' | 'deterministic_local';
    pages: LecturePage[];
    boundary_logs: BoundaryEvaluationLog[];
    page_notes: PageNote[];
    concepts: ConceptIndexEntry[];
    corrections: CorrectionRecord[];
    stripped_citations: StrippedCitationLog[];
    drift_reports: DriftReport[];
    cost_summary: {
        total_llm_calls: number;
        max_llm_calls: number;
        total_estimated_cost_usd: number;
        by_stage: StageCostLog[];
    };
    render_document: RenderDocument;
}
