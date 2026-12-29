import { computeDeterministicEmbedding, cosineSimilarity, tokenOverlapRatio } from '../utils.js';
/**
 * Stage 5 — Citation Grounding Verification.
 * Checks every `links` and `supersedes` reference against the actual cited concept/page.
 * Unverified or unsupported references are stripped (content kept) and logged for audit.
 * On repeated verifier failures, strips the unverified link rather than blocking the pipeline.
 */
export async function runStage5VerifyCitations(note, store, provider, config) {
    const strippedCitations = [];
    const conceptMap = new Map(store.concepts.map((c) => [c.concept_id, c]));
    const pageMap = new Map(store.committedPages.map((p) => [p.page_number, p]));
    const computeLocalGroundingScore = (claimText, citedText) => {
        const forward = tokenOverlapRatio(claimText, citedText);
        const reverse = tokenOverlapRatio(citedText, claimText);
        const embSim = Math.max(0, cosineSimilarity(computeDeterministicEmbedding(claimText, 256), computeDeterministicEmbedding(citedText, 256)));
        return Number(Math.min(0.99, forward * 0.45 + reverse * 0.15 + embSim * 0.4).toFixed(3));
    };
    const verifyWithPreFilter = async (claimText, relation, citedText, citedLabel) => {
        // Cheap deterministic local pre-filter (0 API tokens)
        const localScore = computeLocalGroundingScore(claimText, citedText);
        if (localScore >= config.citationAutoAcceptThreshold) {
            return {
                supported: true,
                confidence: localScore,
                reason: `high_local_grounding (${localScore.toFixed(2)} >= ${config.citationAutoAcceptThreshold}) against ${citedLabel}.`,
            };
        }
        if (relation !== 'supersedes' && localScore < config.citationAutoRejectThreshold) {
            return {
                supported: false,
                confidence: localScore,
                reason: `low_local_grounding (${localScore.toFixed(2)} < ${config.citationAutoRejectThreshold}) against ${citedLabel}.`,
            };
        }
        // Borderline case -> consult LLM verifier
        let lastError;
        for (let attempt = 0; attempt <= config.maxVerificationRetries; attempt++) {
            try {
                return await provider.verifyCitation({ claimText, relation, citedText, citedLabel });
            }
            catch (err) {
                lastError = err;
            }
        }
        return {
            supported: false,
            confidence: 0,
            reason: `Verifier failed after retries: ${String(lastError)}`,
        };
    };
    const verifiedHeadings = [];
    for (const heading of note.headings) {
        const verifiedLinks = [];
        for (const link of heading.links) {
            const concept = conceptMap.get(link.concept_id);
            if (!concept) {
                strippedCitations.push({
                    page_number: note.page_number,
                    heading: heading.heading,
                    target: link.concept_id,
                    relation: link.relation,
                    confidence: 0,
                    reason: `Referenced concept_id "${link.concept_id}" does not exist in Concept Index.`,
                });
                continue;
            }
            const citedText = `${concept.title}. ${concept.description} ${concept.keywords.join(' ')}`;
            const verdict = await verifyWithPreFilter(`${heading.heading}\n${heading.content_markdown}`, link.relation, citedText, `${concept.concept_id} (${concept.title})`);
            if (verdict.supported && verdict.confidence >= Math.min(config.citationConfidenceThreshold, 0.28)) {
                verifiedLinks.push({
                    ...link,
                    target_page: concept.first_page,
                    verification_confidence: verdict.confidence,
                });
            }
            else {
                strippedCitations.push({
                    page_number: note.page_number,
                    heading: heading.heading,
                    target: link.concept_id,
                    relation: link.relation,
                    confidence: verdict.confidence,
                    reason: verdict.reason,
                });
            }
        }
        let verifiedSupersedes = heading.supersedes;
        if (verifiedSupersedes) {
            let citedText = null;
            let citedLabel = verifiedSupersedes.target;
            if (verifiedSupersedes.target_kind === 'concept') {
                const concept = conceptMap.get(verifiedSupersedes.target);
                if (concept) {
                    citedText = `${concept.title}. ${concept.description}`;
                    citedLabel = `${concept.concept_id} (${concept.title})`;
                }
            }
            else {
                const targetPageNum = Number(verifiedSupersedes.target);
                const targetPage = pageMap.get(targetPageNum);
                if (targetPage) {
                    citedText = targetPage.headings
                        .map((h) => `${h.heading}: ${h.content_markdown}`)
                        .join('\n');
                    citedLabel = `Page ${targetPageNum}`;
                }
            }
            if (!citedText) {
                strippedCitations.push({
                    page_number: note.page_number,
                    heading: heading.heading,
                    target: verifiedSupersedes.target,
                    relation: 'supersedes',
                    confidence: 0,
                    reason: `Supersession target "${verifiedSupersedes.target}" could not be resolved.`,
                });
                verifiedSupersedes = null;
            }
            else {
                const verdict = await verifyWithPreFilter(`${heading.heading}\n${heading.content_markdown}`, 'supersedes', citedText, citedLabel);
                if (!verdict.supported) {
                    strippedCitations.push({
                        page_number: note.page_number,
                        heading: heading.heading,
                        target: verifiedSupersedes.target,
                        relation: 'supersedes',
                        confidence: verdict.confidence,
                        reason: verdict.reason,
                    });
                    verifiedSupersedes = null;
                }
            }
        }
        verifiedHeadings.push({
            ...heading,
            links: verifiedLinks,
            supersedes: verifiedSupersedes,
        });
    }
    return {
        verifiedNote: {
            ...note,
            headings: verifiedHeadings,
        },
        strippedCitations,
    };
}
//# sourceMappingURL=stage5VerifyCitations.js.map