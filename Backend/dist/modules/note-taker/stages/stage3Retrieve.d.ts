import type { LLMProvider } from '../llmProvider.js';
import type { ConceptIndexEntry, LecturePage, NoteTakerConfig, PageNote, PageVectorEntry, RetrievalContext } from '../types.js';
export interface DualMemoryStore {
    concepts: ConceptIndexEntry[];
    pageVectors: PageVectorEntry[];
    committedPages: PageNote[];
}
/**
 * Stage 3 — Context Retrieval (dual-store + sliding window).
 * (a) Primary: Concept Index (A-Mem style atomic notes), scored by similarity + recency + importance.
 * (b) Fallback: Page Vector DB queried ONLY if Concept Index returns no match >= threshold (0.72).
 * (c) Sliding Window: Page N-1 full committed notes text ALWAYS injected verbatim.
 */
export declare function runStage3Retrieve(page: LecturePage, store: DualMemoryStore, provider: LLMProvider, config: NoteTakerConfig): Promise<RetrievalContext>;
