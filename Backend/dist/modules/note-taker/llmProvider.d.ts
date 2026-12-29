import type { ConceptIndexEntry, CorrectionCandidate, DriftFinding, LecturePage, PageNote, RetrievalContext, StageCostLog } from './types.js';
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
export interface LLMProvider {
    readonly mode: 'openrouter_free' | 'openrouter' | 'deterministic_local';
    embed(text: string, stage: string): Promise<number[]>;
    classifyBoundary(input: BoundaryClassificationInput): Promise<BoundaryClassificationOutput>;
    synthesizePage(input: SynthesisInput): Promise<PageNote>;
    verifyCitation(input: CitationVerificationInput): Promise<CitationVerificationOutput>;
    auditCheckpoint(input: CheckpointAuditInput): Promise<DriftFinding[]>;
    getCostLogs(): StageCostLog[];
    getTotalCalls(): number;
}
export declare const STAGE4_SYSTEM_PROMPT = "You are a fast, diligent student transcribing and organizing a lecture in real time \u2014 NOT a summarizer.\n\nHard rules:\n- Preserve definitions and formulas near-verbatim.\n- Preserve worked examples step by step (never collapse to \"an example was given\").\n- Preserve instructor emphasis and asides (\"this will be on the exam\", repeated points, distinctive phrasing).\n- You may compress only filler (\"um\", \"uh\", \"like\"), false starts, pure repetition, and administrative chatter.\n- For every content unit, decide using the provided Stage 2 correction hints and Stage 3 context:\n  - \"new_topic\" -> open a fresh heading\n  - \"continuation\" -> append to the current open section\n  - \"elaboration\" -> write the note AND link to an explicit concept_id (never vague \"as mentioned earlier\")\n  - \"correction\" -> propose a supersession referencing an explicit concept_id or page_number with reason\n- Output strictly valid JSON matching the PageNote schema.";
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
    getCostLogs(): StageCostLog[];
    getTotalCalls(): number;
}
export declare function createLLMProvider(maxLlmCalls: number, opts?: {
    strictCheckpoint?: boolean;
}): LLMProvider;
