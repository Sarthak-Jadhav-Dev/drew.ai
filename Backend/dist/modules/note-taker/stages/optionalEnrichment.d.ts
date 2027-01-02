import type { LLMProvider } from '../llmProvider.js';
import type { NoteTakerConfig, PageNote } from '../types.js';
export interface OptionalEnrichmentResult {
    page_notes: PageNote[];
    enriched_blocks: number;
    tips_added: number;
    pitfalls_added: number;
    diagrams_added: number;
    skipped: boolean;
}
/**
 * Step 2 — Optional Additive Enrichment Layer.
 *
 * Runs AFTER the core pipeline produces clean, concept-based, properly classified blocks.
 * Strictly ADDITIVE:
 * - Never modifies existing block headings, block types, or original note text.
 * - Only appends non-obvious `💡 Tip` / `⚠ Common Pitfall` callouts and optional
 *   Mermaid flow diagrams on eligible blocks (skipping history/aside/filler/short notes).
 * - Completely skippable via `config.enableEnrichment = false` (zero extra tokens/latency).
 * - Fails open cleanly if the LLM call errors, preserving core notes intact.
 */
export declare function runOptionalEnrichmentPass(params: {
    pageNotes: PageNote[];
    provider: LLMProvider;
    config: NoteTakerConfig;
}): Promise<OptionalEnrichmentResult>;
