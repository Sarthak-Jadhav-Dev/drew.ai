import type { LLMProvider } from '../llmProvider.js';
import type { NoteTakerConfig, PageNote, StrippedCitationLog } from '../types.js';
import type { DualMemoryStore } from './stage3Retrieve.js';
export interface Stage5Output {
    verifiedNote: PageNote;
    strippedCitations: StrippedCitationLog[];
}
/**
 * Stage 5 — Citation Grounding Verification.
 * Checks every `links` and `supersedes` reference against the actual cited concept/page.
 * Unverified or unsupported references are stripped (content kept) and logged for audit.
 * On repeated verifier failures, strips the unverified link rather than blocking the pipeline.
 */
export declare function runStage5VerifyCitations(note: PageNote, store: DualMemoryStore, provider: LLMProvider, config: NoteTakerConfig): Promise<Stage5Output>;
