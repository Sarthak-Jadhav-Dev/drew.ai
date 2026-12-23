/**
 * Stage 2 — Correction Pre-Scan.
 * Recall-oriented cue-phrase detector extracting self-repair structure:
 * reparandum_span -> interregnum (cue phrase) -> repair_span.
 */
export function runStage2CorrectionPreScan(page, config) {
    const candidates = [];
    // Match longest cues first so "sorry, i meant" takes priority over shorter variants
    const sortedCues = [...config.correctionCues].sort((a, b) => b.length - a.length);
    const sentences = page.sentence_units;
    for (let i = 0; i < sentences.length; i++) {
        const s = sentences[i];
        const lower = s.text.toLowerCase();
        for (const cue of sortedCues) {
            const escaped = cue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = new RegExp(`\\b${escaped}\\b[,:]?`, 'i');
            const match = regex.exec(s.text);
            if (!match)
                continue;
            // Avoid matching casual sentence-initial "actually" unless it implies self-correction
            if (cue.toLowerCase() === 'actually' && match.index === 0 && i === 0) {
                if (!/\b(meant|wrong|not|instead|should be|rephrase|sorry|wait)\b/i.test(lower)) {
                    continue;
                }
            }
            const beforeInSentence = s.text.slice(0, match.index).replace(/[,;\-—\s]+$/g, '').trim();
            const afterInSentence = s.text.slice(match.index + match[0].length).replace(/^[,;\-—\s]+/g, '').trim();
            const reparandumSpan = beforeInSentence.length >= 6
                ? beforeInSentence
                : i > 0
                    ? sentences[i - 1].text
                    : beforeInSentence || '(prior context)';
            const repairSpan = afterInSentence.length >= 6
                ? afterInSentence
                : i + 1 < sentences.length
                    ? sentences[i + 1].text
                    : afterInSentence;
            if (!repairSpan)
                continue;
            candidates.push({
                type: 'correction_candidate',
                cue_phrase: cue,
                reparandum_span: reparandumSpan,
                repair_span: repairSpan,
                sentence_index: s.index,
                start_ts: s.start_ts,
            });
            break; // One primary cue hit per sentence avoids noisy duplicates
        }
    }
    return candidates;
}
//# sourceMappingURL=stage2CorrectionScan.js.map