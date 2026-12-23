import type { LLMProvider } from '../llmProvider.js';
import type { CorrectionCandidate, LecturePage, PageNote, RetrievalContext } from '../types.js';
import type { DualMemoryStore } from './stage3Retrieve.js';
/**
 * Stage 4 — Incremental Synthesis.
 * Produces a structured, schema-validated PageNote (never raw prose).
 */
export declare function runStage4Synthesize(page: LecturePage, correctionCandidates: CorrectionCandidate[], retrievalContext: RetrievalContext, store: DualMemoryStore, provider: LLMProvider): Promise<PageNote>;
