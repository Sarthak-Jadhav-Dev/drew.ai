/**
 * Stage 6 — Memory Update (Atomic Commit).
 * Snapshots in-memory state before writing so any failure rolls back completely — never partial writes.
 * Old superseded concept entries are marked `status: 'superseded'` with `superseded_by` (never deleted).
 */
export async function runStage6Commit(note, store, correctionsLog, provider, nextConceptId) {
    // Prepare embeddings BEFORE mutating the store
    const pageText = note.headings
        .map((h) => `${h.heading}\n${h.content_markdown}`)
        .join('\n\n');
    const pageEmbedding = await provider.embed(pageText, 'stage6_page_index');
    const proposedConcepts = note.proposed_concepts ?? [];
    const conceptEmbeddings = await Promise.all(proposedConcepts.map((c) => provider.embed(`${c.title}. ${c.description} ${c.keywords.join(' ')}`, 'stage6_concept')));
    // Snapshot for atomic rollback
    const conceptsSnapshot = structuredClone(store.concepts);
    const pageVectorsSnapshot = structuredClone(store.pageVectors);
    const committedPagesSnapshot = structuredClone(store.committedPages);
    const correctionsSnapshot = structuredClone(correctionsLog);
    const newConceptIds = [];
    const newCorrections = [];
    try {
        // 1. Upsert new/evolved Concept Index entries
        for (let i = 0; i < proposedConcepts.length; i++) {
            const proposal = proposedConcepts[i];
            const conceptId = nextConceptId();
            const entry = {
                concept_id: conceptId,
                title: proposal.title,
                description: proposal.description,
                keywords: proposal.keywords,
                tags: proposal.tags,
                embedding: conceptEmbeddings[i],
                first_page: note.page_number,
                importance: proposal.importance,
                status: 'active',
                superseded_by: null,
                linked_concepts: [...new Set(proposal.linked_concepts)],
                evolution_log: proposal.evolution_change
                    ? [{ page: note.page_number, change: proposal.evolution_change }]
                    : [],
            };
            store.concepts.push(entry);
            newConceptIds.push(conceptId);
            // Memory evolution: mark prior concept as superseded (never delete) and append evolution_log
            if (proposal.evolves_concept_id) {
                const prior = store.concepts.find((c) => c.concept_id === proposal.evolves_concept_id);
                if (prior) {
                    prior.status = 'superseded';
                    prior.superseded_by = conceptId;
                    prior.evolution_log.push({
                        page: note.page_number,
                        change: proposal.evolution_change ?? `Superseded by ${conceptId}`,
                    });
                    if (!prior.linked_concepts.includes(conceptId)) {
                        prior.linked_concepts.push(conceptId);
                    }
                }
            }
        }
        // 2. Record confirmed supersession corrections
        for (const heading of note.headings) {
            if (heading.supersedes) {
                const record = {
                    page_number: note.page_number,
                    cue_phrase: heading.supersedes.cue_phrase ?? 'self-correction',
                    reparandum_span: heading.supersedes.reparandum_span ?? heading.supersedes.target,
                    repair_span: heading.supersedes.repair_span ?? heading.content_markdown,
                    supersedes: heading.supersedes.target,
                    resolution: 'confirmed_by_llm',
                    reason: heading.supersedes.reason,
                };
                correctionsLog.push(record);
                newCorrections.push(record);
            }
        }
        // 3. Index committed Page Note into Page Vector DB
        store.pageVectors.push({
            page_number: note.page_number,
            start_ts: note.timestamp_range[0],
            end_ts: note.timestamp_range[1],
            text: pageText,
            embedding: pageEmbedding,
        });
        // 4. Append Page Note to final document
        store.committedPages.push(note);
        return { newConceptIds, newCorrections };
    }
    catch (err) {
        // Atomic rollback on any error
        store.concepts = conceptsSnapshot;
        store.pageVectors = pageVectorsSnapshot;
        store.committedPages = committedPagesSnapshot;
        correctionsLog.length = 0;
        correctionsLog.push(...correctionsSnapshot);
        throw err;
    }
}
//# sourceMappingURL=stage6Commit.js.map