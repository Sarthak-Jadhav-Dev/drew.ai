import { averageVectors, cosineSimilarity } from '../utils.js';
/**
 * Stage 1 — Dynamic Segmentation ("Pages").
 * TextTiling-style rolling lexical-cohesion windows + cheap boundary classifier.
 * Guarantees:
 * - Cuts only on sentence boundaries, never mid-sentence.
 * - Minimum page length of 90s (except final trailing remainder).
 * - Hard ceiling stop so no page exceeds ~10 min (configurable).
 */
export async function runStage1Segmentation(ingested, provider, config) {
    const sentences = ingested.sentences;
    if (sentences.length === 0) {
        return { pages: [], boundaryLogs: [] };
    }
    const ceilingSeconds = Math.min(config.hardCeilingSeconds, config.targetCeilingSeconds);
    const hardCeilingSeconds = Math.max(ceilingSeconds, config.hardCeilingSeconds);
    const minPageSeconds = config.minPageSeconds;
    // Precompute dense sentence embeddings for TextTiling rolling windows
    const embeddings = await Promise.all(sentences.map((s) => provider.embed(s.text, 'stage1')));
    // Rolling cohesion score at boundary between (i-1) and i
    const windowSize = 3;
    const cohesionScores = new Array(sentences.length).fill(1);
    for (let i = 1; i < sentences.length; i++) {
        const leftStart = Math.max(0, i - windowSize);
        const rightEnd = Math.min(sentences.length, i + windowSize);
        const leftVec = averageVectors(embeddings.slice(leftStart, i));
        const rightVec = averageVectors(embeddings.slice(i, rightEnd));
        cohesionScores[i] = Number(Math.max(0, cosineSimilarity(leftVec, rightVec)).toFixed(4));
    }
    const pages = [];
    const boundaryLogs = [];
    let startIdx = 0;
    while (startIdx < sentences.length) {
        const pageStartTs = sentences[startIdx].start_ts;
        let cutIdx = null;
        let cutConfidence = 1.0;
        let cutReason = 'end_of_lecture';
        // Gather candidate local minima inside [minPageSeconds, hardCeilingSeconds]
        const candidates = [];
        let ceilingIdx = sentences.length - 1;
        for (let i = startIdx + 1; i < sentences.length; i++) {
            const elapsed = sentences[i - 1].end_ts - pageStartTs;
            if (elapsed > ceilingSeconds && ceilingIdx === sentences.length - 1) {
                ceilingIdx = i;
            }
            if (elapsed > hardCeilingSeconds) {
                ceilingIdx = i;
                break;
            }
            if (elapsed < minPageSeconds) {
                continue;
            }
            const prevScore = cohesionScores[i - 1] ?? 1;
            const curScore = cohesionScores[i];
            const nextScore = cohesionScores[i + 1] ?? 1;
            const isLocalMinimum = curScore <= prevScore && curScore <= nextScore && curScore < 0.7;
            if (isLocalMinimum) {
                candidates.push(i);
            }
        }
        // If remaining lecture fits comfortably inside the hard ceiling, keep as final page
        const remainingDuration = sentences[sentences.length - 1].end_ts - pageStartTs;
        if (remainingDuration <= hardCeilingSeconds && candidates.length === 0) {
            cutIdx = sentences.length;
            cutReason = 'end_of_lecture';
            cutConfidence = 1.0;
        }
        else {
            // Evaluate local minima with the boundary classifier (cap calls per page window for cost control)
            const rankedCandidates = candidates
                .sort((a, b) => cohesionScores[a] - cohesionScores[b])
                .slice(0, 3)
                .sort((a, b) => a - b);
            const transitionCueRe = /\b(now let's move on|moving on|next topic|next up|second part|now let's talk about|switching to|let's turn to|on the other hand|another important concept)\b/i;
            for (const idx of rankedCandidates) {
                const score = cohesionScores[idx];
                const beforeText = sentences
                    .slice(Math.max(startIdx, idx - 3), idx)
                    .map((s) => s.text)
                    .join(' ');
                const afterText = sentences
                    .slice(idx, Math.min(sentences.length, idx + 3))
                    .map((s) => s.text)
                    .join(' ');
                let verdict;
                // Rule-first gating to avoid unnecessary Stage 1 LLM calls
                if (score < config.boundaryAutoSplitCohesion) {
                    verdict = {
                        isTopicChange: true,
                        confidence: Number(Math.min(0.95, 0.8 + (config.boundaryAutoSplitCohesion - score)).toFixed(3)),
                        reason: `Auto-split: cohesion ${score.toFixed(2)} < ${config.boundaryAutoSplitCohesion} (skipped LLM).`,
                    };
                }
                else if (transitionCueRe.test(afterText.slice(0, 180))) {
                    verdict = {
                        isTopicChange: true,
                        confidence: 0.88,
                        reason: 'Auto-split: explicit topic-transition cue detected (skipped LLM).',
                    };
                }
                else if (score > config.boundaryAutoContinueCohesion) {
                    verdict = {
                        isTopicChange: false,
                        confidence: Number(Math.min(0.95, score).toFixed(3)),
                        reason: `Auto-continue: cohesion ${score.toFixed(2)} > ${config.boundaryAutoContinueCohesion} (skipped LLM).`,
                    };
                }
                else {
                    // Ambiguous zone [0.25, 0.55] -> consult boundary classifier LLM
                    verdict = await provider.classifyBoundary({
                        beforeText,
                        afterText,
                        cohesionScore: score,
                    });
                }
                boundaryLogs.push({
                    candidate_sentence_index: idx,
                    timestamp_ts: sentences[idx].start_ts,
                    cohesion_score: score,
                    classifier_decision: verdict.isTopicChange ? 'topic_change' : 'continuation',
                    classifier_confidence: verdict.confidence,
                    accepted: verdict.isTopicChange,
                    reason: verdict.reason,
                });
                if (verdict.isTopicChange) {
                    cutIdx = idx;
                    cutConfidence = verdict.confidence;
                    cutReason = 'topic_change';
                    break;
                }
            }
            if (cutIdx === null) {
                if (remainingDuration <= hardCeilingSeconds) {
                    cutIdx = sentences.length;
                    cutReason = 'end_of_lecture';
                    cutConfidence = 1.0;
                }
                else {
                    cutIdx = Math.max(startIdx + 1, ceilingIdx);
                    cutReason = 'hard_ceiling';
                    cutConfidence = 0.6;
                }
            }
        }
        const slice = sentences.slice(startIdx, cutIdx);
        const pageNumber = pages.length + 1;
        pages.push({
            page_number: pageNumber,
            start_ts: slice[0].start_ts,
            end_ts: slice[slice.length - 1].end_ts,
            raw_text: slice.map((s) => s.text).join(' '),
            sentence_units: slice,
            boundary_confidence: cutConfidence,
            boundary_reason: cutReason,
        });
        startIdx = cutIdx;
    }
    return { pages, boundaryLogs };
}
//# sourceMappingURL=stage1Segment.js.map