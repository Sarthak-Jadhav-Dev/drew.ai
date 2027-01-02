import { type ConceptIndexEntry, type CorrectionCandidate, type DriftFinding, type LecturePage, type PageNote, type RetrievalContext, type StageCostLog } from './types.js';
import { type ConceptHintItem, type ConflictResolution, type DiagramDetail, type EnrichmentBlockInput, type EnrichmentSuggestion, type FlaggedConflict, type WorkerConceptBlock } from './workerTypes.js';
/**
 * Thrown on transient upstream LLM failures (429, 5xx, timeouts) when `strictCheckpoint` is enabled,
 * so the orchestrator can persist the per-page checkpoint and pause instead of silently degrading.
 */
export declare class RetryableLLMError extends Error {
    readonly stage: string;
    readonly statusCode?: number | undefined;
    constructor(message: string, stage: string, statusCode?: number | undefined);
}
/**
 * Build a compact summary of Page N-1 instead of dumping full indented JSON boilerplate.
 */
export declare function formatPreviousPageSummary(note: PageNote): string;
export interface BoundaryClassificationInput {
    beforeText: string;
    afterText: string;
    cohesionScore: number;
}
export interface BoundaryClassificationOutput {
    isTopicChange: boolean;
    confidence: number;
    reason: string;
}
export interface SynthesisInput {
    page: LecturePage;
    correctionCandidates: CorrectionCandidate[];
    retrievalContext: RetrievalContext;
    allActiveConcepts: ConceptIndexEntry[];
}
export interface CitationVerificationInput {
    claimText: string;
    relation: string;
    citedText: string;
    citedLabel: string;
}
export interface CitationVerificationOutput {
    supported: boolean;
    confidence: number;
    reason: string;
}
export interface CheckpointAuditInput {
    pageRange: [number, number];
    rawTranscriptSpan: string;
    accumulatedNotesMarkdown: string;
}
export interface WorkerNoteCallInput {
    page_number: number;
    transcript_segment: string;
    bridge_context: string;
    concept_index_hits: ConceptHintItem[];
    correction_hints: CorrectionCandidate[];
}
export interface DiagramSpecialistInput {
    transcript_segment: string;
    hint: string;
}
export interface LLMProvider {
    readonly mode: 'openrouter_free' | 'openrouter' | 'deterministic_local';
    embed(text: string, stage: string): Promise<number[]>;
    classifyBoundary(input: BoundaryClassificationInput): Promise<BoundaryClassificationOutput>;
    synthesizePage(input: SynthesisInput): Promise<PageNote>;
    verifyCitation(input: CitationVerificationInput): Promise<CitationVerificationOutput>;
    auditCheckpoint(input: CheckpointAuditInput): Promise<DriftFinding[]>;
    runWorkerNoteCall(input: WorkerNoteCallInput): Promise<WorkerConceptBlock[]>;
    runDiagramSpecialist?(input: DiagramSpecialistInput): Promise<DiagramDetail | null>;
    resolveConflictsBatch?(conflicts: FlaggedConflict[]): Promise<ConflictResolution[]>;
    runEnrichmentCall?(blocks: EnrichmentBlockInput[]): Promise<EnrichmentSuggestion[]>;
    getCostLogs(): StageCostLog[];
    getTotalCalls(): number;
}
/**
 * Defensively normalize worker LLM JSON responses (accepts `{ concept_outline, blocks: [...] }`,
 * top-level array, `{ concepts: [...] }`, or single block object).
 * Also filters out any filler-only blocks and repairs literal-first-line headings.
 */
export declare function normalizeWorkerBlocksResponse(raw: unknown, fallbackPageNumber: number): WorkerConceptBlock[] | null;
export declare const STAGE4_SYSTEM_PROMPT = "You are a fast, diligent student transcribing and organizing a lecture in real time \u2014 NOT a summarizer.\n\nHard rules:\n- Preserve definitions and formulas near-verbatim.\n- Preserve worked examples step by step (never collapse to \"an example was given\").\n- Preserve instructor emphasis and asides (\"this will be on the exam\", repeated points, distinctive phrasing).\n- You may compress only filler (\"um\", \"uh\", \"like\"), false starts, pure repetition, and administrative chatter.\n- For every content unit, decide using Stage 2 correction hints and Stage 3 context:\n  - \"new_topic\" -> open a fresh heading\n  - \"continuation\" -> append to the current open section\n  - \"elaboration\" -> write the note AND link to an explicit concept_id (never vague \"as mentioned earlier\")\n  - \"correction\" -> propose a supersession referencing an explicit concept_id or page_number with reason\n- Output strictly valid JSON (no markdown fences) matching this exact schema:\n{\"page_number\":1,\"timestamp_range\":[0,60],\"headings\":[{\"heading\":\"Short Title\",\"type\":\"new_topic|continuation|elaboration|correction\",\"section_kind\":\"definition|example|aside|correction|continuation\",\"callout\":null,\"content_markdown\":\"Markdown notes\",\"citation_ts\":\"00:00\",\"links\":[{\"concept_id\":\"c_0001\",\"relation\":\"elaborates|references|supersedes|builds_on\",\"citation_ts\":\"00:00\"}],\"supersedes\":null}],\"proposed_concepts\":[{\"title\":\"Term\",\"description\":\"Definition\",\"keywords\":[\"kw\"],\"tags\":[\"definition\"],\"importance\":0.8}]}";
/**
 * Defensively normalize free-model LLM JSON responses into our exact PageNote shape
 * before strict Zod validation (handles common synonym keys and markdown-wrapped output).
 */
export declare function normalizePageNoteResponse(raw: unknown, page: LecturePage): PageNote | null;
/**
 * Deterministic, zero-API-key provider implementing the exact same contracts as an LLM provider.
 * Preserves verbatim definitions, formulas, worked examples, and instructor asides.
 */
export declare class DeterministicLocalProvider implements LLMProvider {
    readonly mode: "deterministic_local";
    private tracker;
    constructor(maxLlmCalls?: number);
    embed(text: string, _stage: string): Promise<number[]>;
    classifyBoundary(input: BoundaryClassificationInput): Promise<BoundaryClassificationOutput>;
    synthesizePage(input: SynthesisInput): Promise<PageNote>;
    verifyCitation(input: CitationVerificationInput): Promise<CitationVerificationOutput>;
    auditCheckpoint(input: CheckpointAuditInput): Promise<DriftFinding[]>;
    runWorkerNoteCall(input: WorkerNoteCallInput): Promise<WorkerConceptBlock[]>;
    runEnrichmentCall(blocks: EnrichmentBlockInput[]): Promise<EnrichmentSuggestion[]>;
    runDiagramSpecialist(input: DiagramSpecialistInput): Promise<DiagramDetail | null>;
    resolveConflictsBatch(conflicts: FlaggedConflict[]): Promise<ConflictResolution[]>;
    getCostLogs(): StageCostLog[];
    getTotalCalls(): number;
}
/**
 * OpenAI-compatible HTTP provider using native Node fetch.
 * Automatically falls back cleanly to deterministic parsing if a single non-fatal call fails.
 */
export declare class OpenRouterProvider implements LLMProvider {
    private readonly config;
    readonly mode: 'openrouter_free' | 'openrouter';
    private tracker;
    private fallback;
    constructor(config: {
        apiKey: string;
        baseUrl: string;
        model: string;
        fastModel: string;
        embeddingModel: string;
        siteUrl: string;
        appName: string;
        maxLlmCalls: number;
        enablePromptCaching?: boolean;
        strictCheckpoint?: boolean;
        maxRetries?: number;
        retryBaseMs?: number;
    });
    private getHeaders;
    private buildSystemMessage;
    private isRetryableStatus;
    private sleep;
    private chatJson;
    embed(text: string, stage: string): Promise<number[]>;
    classifyBoundary(input: BoundaryClassificationInput): Promise<BoundaryClassificationOutput>;
    synthesizePage(input: SynthesisInput): Promise<PageNote>;
    verifyCitation(input: CitationVerificationInput): Promise<CitationVerificationOutput>;
    auditCheckpoint(input: CheckpointAuditInput): Promise<DriftFinding[]>;
    runWorkerNoteCall(input: WorkerNoteCallInput): Promise<WorkerConceptBlock[]>;
    runEnrichmentCall(blocks: EnrichmentBlockInput[]): Promise<EnrichmentSuggestion[]>;
    runDiagramSpecialist(input: DiagramSpecialistInput): Promise<DiagramDetail | null>;
    resolveConflictsBatch(conflicts: FlaggedConflict[]): Promise<ConflictResolution[]>;
    getCostLogs(): StageCostLog[];
    getTotalCalls(): number;
}
export declare function createLLMProvider(maxLlmCalls: number, opts?: {
    strictCheckpoint?: boolean;
}): LLMProvider;
