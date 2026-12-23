import { PageNoteSchema } from '../types.js';
/**
 * Stage 4 — Incremental Synthesis.
 * Produces a structured, schema-validated PageNote (never raw prose).
 */
export async function runStage4Synthesize(page, correctionCandidates, retrievalContext, store, provider) {
    const activeConcepts = store.concepts.filter((c) => c.status === 'active');
    const rawNote = await provider.synthesizePage({
        page,
        correctionCandidates,
        retrievalContext,
        allActiveConcepts: activeConcepts,
    });
    // Enforce schema compliance & explicit target references for elaboration/correction
    const parsed = PageNoteSchema.parse(rawNote);
    return {
        ...parsed,
        page_number: page.page_number,
        timestamp_range: [page.start_ts, page.end_ts],
    };
}
//# sourceMappingURL=stage4Synthesize.js.map