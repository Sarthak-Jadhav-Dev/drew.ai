import type { LLMProvider } from '../llmProvider.js';
import type {
  ConceptIndexEntry,
  LecturePage,
  NoteTakerConfig,
  PageNote,
  PageVectorEntry,
  RetrievalContext,
  RetrievedConceptHit,
  RetrievedPageHit,
} from '../types.js';
import { cosineSimilarity } from '../utils.js';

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
export async function runStage3Retrieve(
  page: LecturePage,
  store: DualMemoryStore,
  provider: LLMProvider,
  config: NoteTakerConfig
): Promise<RetrievalContext> {
  const previousPageNote =
    store.committedPages.length > 0
      ? store.committedPages[store.committedPages.length - 1]
      : null;

  const queryEmbedding = await provider.embed(page.raw_text, 'stage3_query');

  const activeConcepts = store.concepts.filter((c) => c.status === 'active');
  const conceptHits: RetrievedConceptHit[] = activeConcepts
    .map((concept) => {
      const similarity = Math.max(0, cosineSimilarity(queryEmbedding, concept.embedding));
      const pageDistance = Math.max(0, page.page_number - concept.first_page);
      const recencyScore = 1 / (1 + pageDistance * 0.25);
      const importanceScore = concept.importance;
      const blendedScore = similarity * 0.65 + recencyScore * 0.2 + importanceScore * 0.15;
      return {
        concept,
        similarity: Number(similarity.toFixed(4)),
        recency_score: Number(recencyScore.toFixed(4)),
        importance_score: Number(importanceScore.toFixed(4)),
        blended_score: Number(blendedScore.toFixed(4)),
      };
    })
    .sort((a, b) => b.blended_score - a.blended_score)
    .slice(0, config.topKConcepts);

  const topConceptSimilarity =
    conceptHits.length > 0 ? Math.max(...conceptHits.map((h) => h.similarity)) : 0;

  // Fallback to Page Vector DB ONLY when Concept Index falls below threshold (default 0.72)
  const shouldFallback =
    topConceptSimilarity < config.conceptSimilarityThreshold && store.pageVectors.length > 0;

  let pageHits: RetrievedPageHit[] = [];
  if (shouldFallback) {
    pageHits = store.pageVectors
      .map((entry) => ({
        page_number: entry.page_number,
        start_ts: entry.start_ts,
        end_ts: entry.end_ts,
        text: entry.text,
        similarity: Number(Math.max(0, cosineSimilarity(queryEmbedding, entry.embedding)).toFixed(4)),
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, config.topKPages);
  }

  return {
    previous_page_note: previousPageNote,
    concept_hits: conceptHits,
    used_page_vector_fallback: shouldFallback,
    page_hits: pageHits,
    top_concept_similarity: Number(topConceptSimilarity.toFixed(4)),
  };
}
