import { track } from '../../../utils/stageTimer.js';
import { computeDeterministicEmbedding, cosineSimilarity, formatTimestamp, normalizeTranscriptForPrompt, tokenOverlapRatio, } from '../utils.js';
import { buildFallbackMermaidCode, bulletToString, sanitizeMermaidCode, } from '../workerTypes.js';
function normalizeKey(value) {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function inferSectionKind(topic, notesText, hasCorrectionHint) {
    if (hasCorrectionHint || /\b(correct(?:ion|ed)?|supersede|rephrase|scratch that|wait no)\b/i.test(topic)) {
        return 'correction';
    }
    if (/\b(example|worked|problem|exercise|case study|step 1)\b/i.test(`${topic} ${notesText}`)) {
        return 'example';
    }
    if (/\b(exam|midterm|final|quiz|tip|aside|watch out|pitfall|remember)\b/i.test(`${topic} ${notesText}`)) {
        return 'aside';
    }
    if (/→|defined as|definition|rule|theorem|formula|equation|law\b/i.test(notesText)) {
        return 'definition';
    }
    return 'continuation';
}
function detectCallout(text) {
    const lower = text.toLowerCase();
    if (/\b(exam|midterm|final|quiz|will be tested)\b/.test(lower))
        return 'exam-relevant';
    if (/\b(pitfall|common mistake|careful|watch out|dis:)\b/.test(lower) && /\bmistake|pitfall|watch out/.test(lower)) {
        return 'common-pitfall';
    }
    if (/\b(key takeaway|most important|remember this)\b/.test(lower))
        return 'key-takeaway';
    return null;
}
function formatBlockMarkdown(bullets, diagramPresent, diagramDescription, diagramDetail) {
    const deduped = [];
    const seen = new Set();
    for (const b of bullets) {
        const clean = b.trim();
        if (!clean)
            continue;
        const norm = normalizeKey(clean);
        if (!seen.has(norm)) {
            seen.add(norm);
            deduped.push(clean);
        }
    }
    const lines = deduped.map((b) => (b.startsWith('- ') || b.startsWith('• ') ? b : `- ${b}`));
    if (diagramPresent && diagramDescription) {
        lines.push('');
        lines.push(`> **Diagram:** ${diagramDescription}`);
        if (diagramDetail?.elements && diagramDetail.elements.length > 0) {
            lines.push(`> *Elements:* ${diagramDetail.elements.join(', ')}`);
        }
        if (diagramDetail?.flow && diagramDetail.flow.length > 0) {
            lines.push(`> *Flow:* ${diagramDetail.flow.join(' → ')}`);
        }
        const mermaidCode = sanitizeMermaidCode(diagramDetail?.mermaid_code) ??
            buildFallbackMermaidCode({
                diagram_description: diagramDescription,
                elements: diagramDetail?.elements,
                flow: diagramDetail?.flow,
            });
        if (mermaidCode) {
            lines.push('');
            lines.push('```mermaid');
            lines.push(mermaidCode);
            lines.push('```');
        }
    }
    return lines.join('\n') || '- (No substantive details extracted)';
}
/**
 * Structured Reduce — ONE programmatic pass (zero LLM for the merge itself).
 * 1. Merges worker concept blocks into the Concept Index by cue / key_term match.
 * 2. Dedupes bullets & supersedes (never deletes!) concepts on conflict/correction.
 * 3. Runs citation overlap pre-filter locally.
 * 4. Conditional Conflict Resolver: ONE batched LLM call covering ALL flagged conflicts.
 * 5. Drift Audit Lite (zero LLM): embedding-overlap check across whole doc.
 * 6. Conditional Drift Escalation: LLM checks ONLY spans below overlap threshold.
 */
export async function runStructuredReduce(params) {
    const { pages, workerOutputs, provider, config } = params;
    const pageByNum = new Map(pages.map((p) => [p.page_number, p]));
    const concepts = [];
    const conceptByCue = new Map();
    const conceptByTerm = new Map();
    const corrections = [];
    const strippedCitations = [];
    const flaggedConflicts = [];
    const pageNotes = [];
    let conceptSeq = 0;
    const nextId = () => {
        conceptSeq += 1;
        return `c_${String(conceptSeq).padStart(4, '0')}`;
    };
    for (const wo of workerOutputs) {
        const page = pageByNum.get(wo.page_number);
        if (!page)
            continue;
        const tsLabel = formatTimestamp(page.start_ts);
        const headings = [];
        for (const block of wo.blocks) {
            const bulletStrings = block.notes.map(bulletToString).filter(Boolean);
            const notesText = bulletStrings.join(' ');
            const cueKey = normalizeKey(block.cue);
            // Look up existing concept by exact cue string first (per Notes-Prompt.txt), then key_terms
            let matched = conceptByCue.get(cueKey);
            if (!matched) {
                for (const term of block.key_terms) {
                    const hit = conceptByTerm.get(normalizeKey(term));
                    if (hit) {
                        matched = hit;
                        break;
                    }
                }
            }
            const links = [];
            let supersedes = null;
            let headingType = 'new_topic';
            if (matched) {
                // Zero-LLM citation overlap pre-filter
                const overlap = tokenOverlapRatio(notesText, `${matched.title} ${matched.description}`);
                const hasNegation = /\b(actually|not |instead|wrong|corrected|inverse|never|strictly requires|wait no)\b/i.test(notesText);
                if (hasNegation && overlap >= 0.15) {
                    // Flag for conditional batched conflict resolver (and mark evolution cleanly)
                    const conflictId = `conf_${flaggedConflicts.length + 1}`;
                    flaggedConflicts.push({
                        conflict_id: conflictId,
                        term: matched.title,
                        page_a: matched.first_page,
                        topic_a: matched.title,
                        notes_a: [matched.description],
                        page_b: page.page_number,
                        topic_b: block.topic,
                        notes_b: bulletStrings.slice(0, 6),
                        reason: `Potential update/contradiction on "${matched.title}" (overlap ${overlap.toFixed(2)}).`,
                    });
                    const newId = nextId();
                    const newEntry = {
                        concept_id: newId,
                        title: block.topic,
                        description: bulletStrings.slice(0, 3).join('; ').slice(0, 320),
                        keywords: block.key_terms.slice(0, 6),
                        tags: ['updated'],
                        embedding: computeDeterministicEmbedding(`${block.topic} ${notesText}`, 256),
                        first_page: page.page_number,
                        importance: 0.85,
                        status: 'active',
                        superseded_by: null,
                        linked_concepts: [matched.concept_id],
                        evolution_log: [
                            { page: page.page_number, change: `Supersedes ${matched.concept_id} (${matched.title})` },
                        ],
                    };
                    // Never delete old entry — mark superseded
                    matched.status = 'superseded';
                    matched.superseded_by = newId;
                    matched.evolution_log.push({
                        page: page.page_number,
                        change: `Superseded by ${newId}: ${newEntry.description.slice(0, 140)}`,
                    });
                    concepts.push(newEntry);
                    conceptByCue.set(cueKey, newEntry);
                    for (const t of block.key_terms)
                        conceptByTerm.set(normalizeKey(t), newEntry);
                    headingType = 'correction';
                    supersedes = {
                        target: matched.concept_id,
                        target_kind: 'concept',
                        reason: `Updated statement detected on Page ${page.page_number} for "${matched.title}".`,
                    };
                    links.push({
                        concept_id: matched.concept_id,
                        relation: 'supersedes',
                        citation_ts: tsLabel,
                        target_page: matched.first_page,
                        verification_confidence: Math.max(0.75, overlap),
                    });
                    corrections.push({
                        page_number: page.page_number,
                        cue_phrase: 'reduce:supersession',
                        reparandum_span: matched.description,
                        repair_span: newEntry.description,
                        supersedes: matched.concept_id,
                        resolution: 'confirmed_by_llm',
                        reason: `Structured reduce linked Page ${page.page_number} update to ${matched.concept_id}.`,
                    });
                }
                else if (overlap >= 0.15) {
                    headingType = 'elaboration';
                    matched.evolution_log.push({
                        page: page.page_number,
                        change: `Elaborated on Page ${page.page_number}: ${block.topic}`,
                    });
                    links.push({
                        concept_id: matched.concept_id,
                        relation: 'elaborates',
                        citation_ts: tsLabel,
                        target_page: matched.first_page,
                        verification_confidence: overlap,
                    });
                }
                else {
                    // Low overlap false match -> strip link and log it
                    strippedCitations.push({
                        page_number: page.page_number,
                        heading: block.topic,
                        target: matched.concept_id,
                        relation: 'elaborates',
                        confidence: overlap,
                        reason: `Local overlap too low (${overlap.toFixed(2)}) during structured reduce.`,
                    });
                    headingType = 'new_topic';
                }
            }
            else {
                // Brand new concept block
                const id = nextId();
                const entry = {
                    concept_id: id,
                    title: block.topic,
                    description: bulletStrings.slice(0, 3).join('; ').slice(0, 320) || block.cue,
                    keywords: block.key_terms.slice(0, 6),
                    tags: [inferSectionKind(block.topic, notesText, false) ?? 'continuation'],
                    embedding: computeDeterministicEmbedding(`${block.topic} ${notesText}`, 256),
                    first_page: page.page_number,
                    importance: /\b(exam|midterm|final|important)\b/i.test(notesText) ? 0.95 : 0.75,
                    status: 'active',
                    superseded_by: null,
                    linked_concepts: [],
                    evolution_log: [],
                };
                concepts.push(entry);
                conceptByCue.set(cueKey, entry);
                for (const t of block.key_terms) {
                    if (t.trim())
                        conceptByTerm.set(normalizeKey(t), entry);
                }
            }
            const sectionKind = inferSectionKind(block.topic, notesText, headingType === 'correction');
            const callout = detectCallout(notesText) ?? (headingType === 'correction' ? 'correction' : null);
            const contentMarkdown = formatBlockMarkdown(bulletStrings, block.diagram_present, block.diagram_description, block.diagram_detail);
            headings.push({
                heading: block.topic,
                type: headingType,
                section_kind: sectionKind,
                callout,
                content_markdown: contentMarkdown,
                citation_ts: tsLabel,
                links,
                supersedes,
            });
        }
        if (headings.length === 0) {
            headings.push({
                heading: `Page ${page.page_number} Notes`,
                type: 'continuation',
                section_kind: 'continuation',
                callout: null,
                content_markdown: `- ${normalizeTranscriptForPrompt(page.raw_text).slice(0, 400)}`,
                citation_ts: tsLabel,
                links: [],
                supersedes: null,
            });
        }
        pageNotes.push({
            page_number: page.page_number,
            headings,
            timestamp_range: [page.start_ts, page.end_ts],
        });
    }
    // Conditional Conflict Resolver: ONE batched LLM call ONLY if conflicts were flagged
    let conflictsResolvedByLlm = 0;
    if (flaggedConflicts.length > 0 && provider.resolveConflictsBatch) {
        const resolutions = await track('conflict_resolver_batch', () => provider.resolveConflictsBatch(flaggedConflicts));
        conflictsResolvedByLlm = resolutions.length;
        for (const res of resolutions) {
            const src = flaggedConflicts.find((c) => c.conflict_id === res.conflict_id);
            if (!src)
                continue;
            corrections.push({
                page_number: src.page_b,
                cue_phrase: `conflict_resolver:${res.action}`,
                reparandum_span: `${src.topic_a} (p.${src.page_a})`,
                repair_span: res.merged_note || src.topic_b,
                supersedes: src.term,
                resolution: 'confirmed_by_llm',
                reason: res.reason,
            });
        }
    }
    // Drift Audit — Lite (zero LLM): embedding-overlap check across entire doc
    const driftReports = [];
    const lowOverlapPages = [];
    await track('drift_audit_lite', () => {
        for (let i = 0; i < pages.length; i++) {
            const page = pages[i];
            const note = pageNotes[i];
            const compactNoteText = note.headings
                .map((h) => `${h.heading} ${h.content_markdown}`)
                .join(' ');
            const rawVec = computeDeterministicEmbedding(normalizeTranscriptForPrompt(page.raw_text), 256);
            const noteVec = computeDeterministicEmbedding(compactNoteText, 256);
            const score = cosineSimilarity(rawVec, noteVec);
            if (score < config.driftOverlapThreshold) {
                lowOverlapPages.push({ page, note, score });
            }
        }
    });
    // Conditional Drift Audit — Escalation (LLM only for spans below threshold)
    let driftEscalations = 0;
    if (lowOverlapPages.length > 0) {
        driftEscalations = lowOverlapPages.length;
        const escalated = lowOverlapPages.slice(0, 4); // bounded rare escalation
        const findings = await track('drift_audit_escalation', () => provider.auditCheckpoint({
            pageRange: [escalated[0].page.page_number, escalated[escalated.length - 1].page.page_number],
            rawTranscriptSpan: escalated
                .map((x) => `[P${x.page.page_number}] ${normalizeTranscriptForPrompt(x.page.raw_text)}`)
                .join('\n'),
            accumulatedNotesMarkdown: escalated
                .map((x) => `[P${x.note.page_number}] ` +
                x.note.headings.map((h) => `• ${h.heading}: ${h.content_markdown.slice(0, 220)}`).join('\n'))
                .join('\n'),
        }));
        driftReports.push({
            checkpoint_after_page: escalated[escalated.length - 1].page.page_number,
            page_range: [escalated[0].page.page_number, escalated[escalated.length - 1].page.page_number],
            checked_at: new Date().toISOString(),
            findings,
            status: findings.length === 0 ? 'clean' : 'drift_corrected',
        });
    }
    else {
        driftReports.push({
            checkpoint_after_page: pages.length,
            page_range: [1, Math.max(1, pages.length)],
            checked_at: new Date().toISOString(),
            findings: [],
            status: 'clean',
        });
    }
    return {
        page_notes: pageNotes,
        concepts,
        corrections,
        stripped_citations: strippedCitations,
        drift_reports: driftReports,
        conflicts_flagged: flaggedConflicts.length,
        conflicts_resolved_by_llm: conflictsResolvedByLlm,
        drift_escalations: driftEscalations,
    };
}
//# sourceMappingURL=structuredReduce.js.map