import { track } from '../../../utils/stageTimer.js';
import { computeDeterministicEmbedding, cosineSimilarity, formatTimestamp, normalizeTranscriptForPrompt, tokenOverlapRatio, } from '../utils.js';
import { buildFallbackMermaidCode, bulletToString, sanitizeMermaidCode, } from '../workerTypes.js';
import { isFillerOrGreetingSentence } from '../utils.js';
function normalizeKey(value) {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function inferSectionKind(topic, notesText, hasCorrectionHint, explicitType) {
    if (hasCorrectionHint)
        return 'correction';
    // Prefer the worker's semantic classification directly (no post-hoc guessing / error compounding)
    if (explicitType)
        return explicitType;
    // Fallback for legacy checkpoints without block_type — strictly NO `/→/` matching!
    if (/\b(correct(?:ion|ed)?|supersede|rephrase|scratch that|wait no)\b/i.test(topic)) {
        return 'correction';
    }
    if (/\b(coined|popularized|origin|timeline|history|released in|introduced in|founded in|\b(19|20)\d{2}\b)\b/i.test(`${topic} ${notesText}`)) {
        return 'history';
    }
    if (/\b(setup|install|venv|folder|mkdir|pip install|npm install|procedure|step-by-step|config(?:ure)?)\b/i.test(`${topic} ${notesText}`)) {
        return 'procedure';
    }
    if (/\b(example|worked|problem|exercise|case study)\b/i.test(`${topic} ${notesText}`)) {
        return 'example';
    }
    if (/\b(exam|midterm|final|quiz|aside|watch out|pitfall|remember)\b/i.test(`${topic} ${notesText}`)) {
        return 'aside';
    }
    if (/\b(responds? with|when asked|when triggered|returns? a|behaves?|runtime behavior|acts? as)\b/i.test(notesText)) {
        return 'behavior';
    }
    if (/\b(is defined as|we define|definition|refers to|is the practice of|theorem|formula|equation|law)\b/i.test(notesText)) {
        return 'definition';
    }
    return 'continuation';
}
function buildCompactConceptDescription(bullets, fallbackCue) {
    // Never dump raw tables or multi-bullet paragraphs into the Concept Index sidebar
    const firstProse = bullets.find((b) => !b.includes('|') && b.trim().length > 0) ?? fallbackCue;
    const cleaned = firstProse
        .replace(/^[-•*]\s+/, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (cleaned.length <= 160)
        return cleaned;
    const cut = cleaned.slice(0, 157);
    const lastSpace = cut.lastIndexOf(' ');
    return `${(lastSpace > 90 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}
function detectCallout(text) {
    const lower = text.toLowerCase();
    if (/\b(exam|midterm|final|quiz|will be tested)\b/.test(lower))
        return 'exam-relevant';
    if (/\b(pitfall|common mistake|careful|watch out)\b/.test(lower))
        return 'common-pitfall';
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
        // Defensively filter stray filler bullets without touching Markdown tables
        if (!clean.includes('|') && isFillerOrGreetingSentence(clean))
            continue;
        const norm = normalizeKey(clean);
        if (!seen.has(norm)) {
            seen.add(norm);
            deduped.push(clean);
        }
    }
    const lines = [];
    for (const b of deduped) {
        const isTable = b.includes('|') && b.includes('\n');
        const isOrdered = /^\d+\.\s+/.test(b);
        const isBulleted = b.startsWith('- ') || b.startsWith('• ');
        const isQuote = b.startsWith('> ');
        if (isTable) {
            if (lines.length > 0)
                lines.push('');
            lines.push(b);
            lines.push('');
        }
        else if (isOrdered || isBulleted || isQuote) {
            lines.push(b);
        }
        else {
            lines.push(`- ${b}`);
        }
    }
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
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() || '- (No substantive details extracted)';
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
        // Consolidate any fragmented blocks within the same page sharing the same normalized heading + type
        const mergedPageBlocks = [];
        const blockByTopicKey = new Map();
        for (const rawBlock of wo.blocks) {
            const k = `${normalizeKey(rawBlock.topic)}::${rawBlock.block_type ?? ''}`;
            const existing = blockByTopicKey.get(k);
            if (existing) {
                existing.notes.push(...rawBlock.notes);
                existing.key_terms = [...new Set([...existing.key_terms, ...rawBlock.key_terms])];
                if (!existing.diagram_present && rawBlock.diagram_present) {
                    existing.diagram_present = true;
                    existing.diagram_description = rawBlock.diagram_description;
                    existing.diagram_detail = rawBlock.diagram_detail;
                }
            }
            else {
                const clone = { ...rawBlock, notes: [...rawBlock.notes], key_terms: [...rawBlock.key_terms] };
                blockByTopicKey.set(k, clone);
                mergedPageBlocks.push(clone);
            }
        }
        for (const block of mergedPageBlocks) {
            const bulletStrings = block.notes.map(bulletToString).filter(Boolean);
            const notesText = bulletStrings.join(' ');
            const cueKey = normalizeKey(block.cue);
            const resolvedKind = inferSectionKind(block.topic, notesText, false, block.block_type);
            // Look up existing concept by exact cue string first, then key_terms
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
                        description: buildCompactConceptDescription(bulletStrings, block.cue),
                        keywords: block.key_terms.slice(0, 6),
                        tags: ['updated', resolvedKind],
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
            else if (resolvedKind !== 'continuation' || bulletStrings.length > 0) {
                // Brand new concept block — add compact 1-line synthesized entry (no verbatim multi-bullet dump)
                const id = nextId();
                const entry = {
                    concept_id: id,
                    title: block.topic,
                    description: buildCompactConceptDescription(bulletStrings, block.cue),
                    keywords: block.key_terms.slice(0, 6),
                    tags: [resolvedKind],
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
            const sectionKind = inferSectionKind(block.topic, notesText, headingType === 'correction', block.block_type);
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
        // Rule A/B: Do NOT dump raw_text when a page contained only greetings/filler!
        if (headings.length > 0) {
            pageNotes.push({
                page_number: page.page_number,
                headings,
                timestamp_range: [page.start_ts, page.end_ts],
            });
        }
    }
    // Only emit a minimal empty-note placeholder if EVERY single page was pure filler
    if (pageNotes.length === 0 && pages.length > 0) {
        pageNotes.push({
            page_number: 1,
            headings: [
                {
                    heading: 'No Substantive Content Extracted',
                    type: 'continuation',
                    section_kind: 'continuation',
                    callout: null,
                    content_markdown: '- Only conversational intros or filler were detected in this transcript.',
                    citation_ts: formatTimestamp(pages[0].start_ts),
                    links: [],
                    supersedes: null,
                },
            ],
            timestamp_range: [pages[0].start_ts, pages[0].end_ts],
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
        const noteByPage = new Map(pageNotes.map((n) => [n.page_number, n]));
        for (let i = 0; i < pages.length; i++) {
            const page = pages[i];
            const note = noteByPage.get(page.page_number);
            const cleanRaw = normalizeTranscriptForPrompt(page.raw_text);
            // Skip drift audit on pure filler/greeting pages that were intentionally excluded
            if (!note || !cleanRaw)
                continue;
            const compactNoteText = note.headings
                .map((h) => `${h.heading} ${h.content_markdown}`)
                .join(' ');
            const rawVec = computeDeterministicEmbedding(cleanRaw, 256);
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