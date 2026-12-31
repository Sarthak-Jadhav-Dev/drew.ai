import { runStage2CorrectionPreScan } from './stage2CorrectionScan.js';
import { computeDeterministicEmbedding, cosineSimilarity, extractKeywords, normalizeTranscriptForPrompt, } from '../utils.js';
const DIAGRAM_CUE_RE = /\b(diagram|figure|graph|waveform|bitstream|chart|plot|draw(?:ing|n)?|sketch|as shown|shown here|look at the|on the screen|on the board|architecture|circuit|schematic|flow\s*chart|timeline|table below|see this)\b/i;
/**
 * Batch Context Prep (zero LLM).
 * Precomputes context for EVERY page at once before any parallel worker spawns — no sequential waiting:
 * - bridge_context: concise preview of the previous page
 * - concept_index_hits: top-k keywords/cues from earlier pages
 * - diagram_cue_flag: regex hint for conditional diagram-specialist call
 * - correction_hints: Stage 2 self-repair candidates
 */
export function runBatchContextPrep(pages, config) {
    const pageVectors = pages.map((p) => computeDeterministicEmbedding(normalizeTranscriptForPrompt(p.raw_text), 256));
    const pageKeywords = pages.map((p) => extractKeywords(p.raw_text, 6));
    // Build deterministic cue labels for every page's top keywords so workers can reuse exact cues
    const priorCueBank = [];
    const seenTerms = new Set();
    const prepared = [];
    for (let i = 0; i < pages.length; i++) {
        const page = pages[i];
        const correctionHints = runStage2CorrectionPreScan(page, config);
        const diagramCueFlag = DIAGRAM_CUE_RE.test(page.raw_text);
        // Compact bridge context from previous page (zero LLM)
        let bridgeContext = 'None (first segment).';
        if (i > 0) {
            const prev = pages[i - 1];
            const prevKws = pageKeywords[i - 1].slice(0, 4).join(', ');
            const prevTail = normalizeTranscriptForPrompt(prev.sentence_units.slice(-2).map((s) => s.text).join(' ')).slice(0, 240);
            bridgeContext = `Prev page ${prev.page_number} covered: ${prevKws || 'general intro'}. Ended with: ${prevTail}`;
        }
        // Retrieve top-k concept hints from earlier pages by local cosine similarity
        let conceptIndexHits = [];
        if (i > 0 && priorCueBank.length > 0) {
            const scored = priorCueBank
                .map((item) => {
                const itemPageIdx = item.first_page - 1;
                const sim = cosineSimilarity(pageVectors[i], pageVectors[itemPageIdx] ?? []);
                const termMatch = page.raw_text.toLowerCase().includes(item.term.toLowerCase()) ? 0.35 : 0;
                return { item, score: sim + termMatch };
            })
                .filter((x) => x.score > 0.15)
                .sort((a, b) => b.score - a.score)
                .slice(0, config.topKConcepts);
            conceptIndexHits = scored.map((s) => s.item);
        }
        prepared.push({
            page_number: page.page_number,
            page_index: i,
            bridge_context: bridgeContext,
            concept_index_hits: conceptIndexHits,
            diagram_cue_flag: diagramCueFlag,
            correction_hints: correctionHints,
        });
        // Register this page's keywords into the cue bank for subsequent pages
        for (const kw of pageKeywords[i].slice(0, 4)) {
            const norm = kw.toLowerCase();
            if (!seenTerms.has(norm) && kw.length >= 3) {
                seenTerms.add(norm);
                const titled = kw.charAt(0).toUpperCase() + kw.slice(1);
                priorCueBank.push({
                    term: kw,
                    cue: `${titled} — how?`,
                    first_page: page.page_number,
                });
            }
        }
    }
    return prepared;
}
//# sourceMappingURL=batchContextPrep.js.map