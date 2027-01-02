import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
const CIRCLED_NUMS = [
    '①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩',
    '⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳',
];
function toCircledNum(n) {
    return CIRCLED_NUMS[n - 1] ?? `(${n})`;
}
/**
 * Deterministic verbatim parser for Cornell layout features (PDF Generator.txt):
 * - Separates explicit Adv:/Dis: lines into `.adv-dis-block`
 * - Separates `> **Diagram:** ...` into `.diagram-placeholder`
 * - Flags `[uncertain]` with `(unclear in source)`
 * - Never alters, shortens, or rephrases any note wording or `→` arrows.
 */
function parseCornellContent(markdown) {
    const bullets = [];
    const adv_dis_lines = [];
    const diagram_descriptions = [];
    const mermaid_diagrams = [];
    // Extract fenced ```mermaid ... ``` blocks before line-by-line bullet parsing
    const strippedMarkdown = markdown.replace(/```mermaid\s*\r?\n([\s\S]*?)```/gi, (_full, code) => {
        const cleaned = code.trim();
        if (cleaned) {
            mermaid_diagrams.push({ code: cleaned });
        }
        return '';
    });
    for (const rawLine of strippedMarkdown.split('\n')) {
        const line = rawLine.trim();
        if (!line)
            continue;
        // Diagram placeholder line (`> **Diagram:** ...` or `[diagram: ...]`)
        const diagMatch = line.match(/^>\s*\*\*Diagram:\*\*\s*(.+)$/i) ??
            line.match(/^\[diagram:\s*(.+)\]$/i);
        if (diagMatch?.[1]) {
            diagram_descriptions.push(diagMatch[1].trim());
            continue;
        }
        if (/^>\s*\*(?:Elements|Flow):\*/i.test(line)) {
            // Keep elements/flow verbatim inside the preceding diagram description
            const extra = line.replace(/^>\s*/, '').replace(/\*/g, '').trim();
            if (diagram_descriptions.length > 0) {
                diagram_descriptions[diagram_descriptions.length - 1] += ` — ${extra}`;
            }
            continue;
        }
        let cleaned = line.replace(/^[-•]\s+/, '').replace(/^>\s+/, '').trim();
        if (!cleaned)
            continue;
        const isUncertain = /\[uncertain\]|\(unclear in source\)/i.test(cleaned);
        cleaned = cleaned.replace(/\s*\[uncertain\]\s*/gi, ' ').replace(/\s*\(unclear in source\)\s*/gi, ' ').trim();
        if (/^(?:Adv|Advantage|Advantages)\s*[:→-]/i.test(cleaned)) {
            adv_dis_lines.push({
                kind: 'adv',
                text_html: sanitizeHtml(marked.parseInline(cleaned, { async: false }), SANITIZE_OPTIONS),
            });
            continue;
        }
        if (/^(?:Dis|Disadvantage|Disadvantages)\s*[:→-]/i.test(cleaned)) {
            adv_dis_lines.push({
                kind: 'dis',
                text_html: sanitizeHtml(marked.parseInline(cleaned, { async: false }), SANITIZE_OPTIONS),
            });
            continue;
        }
        bullets.push({
            text_html: sanitizeHtml(marked.parseInline(cleaned, { async: false }), SANITIZE_OPTIONS),
            is_uncertain: isUncertain,
        });
    }
    // Pair captions from diagram_descriptions onto extracted Mermaid diagrams when present
    for (let i = 0; i < mermaid_diagrams.length; i++) {
        if (diagram_descriptions[i]) {
            mermaid_diagrams[i].caption = diagram_descriptions[i];
        }
    }
    return { bullets, adv_dis_lines, diagram_descriptions, mermaid_diagrams };
}
marked.setOptions({
    gfm: true,
    breaks: true,
});
const SANITIZE_OPTIONS = {
    allowedTags: [
        'p', 'br', 'strong', 'b', 'em', 'i', 'u', 'code', 'pre',
        'ul', 'ol', 'li', 'blockquote', 'h3', 'h4', 'h5', 'h6',
        'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'a', 'span',
        'figure', 'figcaption', 'div',
    ],
    allowedAttributes: {
        a: ['href', 'title'],
        code: ['class'],
        pre: ['class'],
        div: ['class'],
        figure: ['class'],
        figcaption: ['class'],
        span: ['class'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    disallowedTagsMode: 'discard',
};
const TYPE_LABELS = {
    definition: 'Definition',
    history: 'Event / History',
    behavior: 'Behavior',
    example: 'Worked Example',
    procedure: 'Procedure',
    aside: 'Instructor Aside',
    correction: 'Correction',
    continuation: 'Notes',
};
function makeAnchor(prefix, raw) {
    const slug = raw
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48);
    return `${prefix}-${slug || 'item'}`;
}
function renderMarkdownSafe(markdown) {
    // Escape any raw HTML tags embedded directly in markdown before passing to marked,
    // then sanitize the resulting HTML with a strict allowlist.
    const escapedInput = markdown.replace(/<([/a-zA-Z][^>]*)>/g, '&lt;$1&gt;');
    const rawHtml = marked.parse(escapedInput, { async: false });
    // Convert fenced ```mermaid code blocks into clean figure containers for PDF compilation
    const withMermaid = rawHtml.replace(/<pre><code class="language-mermaid">([\s\S]*?)<\/code><\/pre>/gi, '<figure class="mermaid-figure"><pre class="mermaid">$1</pre></figure>');
    return sanitizeHtml(withMermaid, SANITIZE_OPTIONS);
}
/**
 * Stage B — Field Mapping.
 * Pure, deterministic, unit-testable transformation: (RenderDocument, template_id) -> TemplateContext.
 * Zero AI calls. Never leaks revision_notes where visible === false.
 */
export function runStageBMapFields(document, templateId) {
    // Alphabetically sort glossary and assign stable anchors
    const seenAnchors = new Set();
    const uniqueAnchor = (base) => {
        let candidate = base;
        let i = 2;
        while (seenAnchors.has(candidate)) {
            candidate = `${base}-${i}`;
            i += 1;
        }
        seenAnchors.add(candidate);
        return candidate;
    };
    const glossarySorted = [...document.glossary]
        .sort((a, b) => a.term.localeCompare(b.term, 'en', { sensitivity: 'base' }))
        .map((item) => ({
        term: item.term,
        anchor: uniqueAnchor(makeAnchor('gloss', item.term)),
        definition_html: renderMarkdownSafe(item.definition),
        first_seen: item.first_seen,
    }));
    const findGlossaryAnchor = (heading, citation) => {
        if (glossarySorted.length === 0)
            return null;
        const probe = `${heading} ${citation ?? ''}`.toLowerCase();
        for (const entry of glossarySorted) {
            const termLower = entry.term.toLowerCase();
            if (termLower.length >= 3 && probe.includes(termLower)) {
                return entry.anchor;
            }
        }
        return null;
    };
    const typeCounts = {
        definition: 0,
        history: 0,
        behavior: 0,
        example: 0,
        procedure: 0,
        aside: 0,
        correction: 0,
        continuation: 0,
    };
    const toc = [];
    const renderedSections = [];
    const sectionsPerPageEst = templateId === 'outline' ? 4 : templateId === 'concept-map-sidebar' ? 5 : 4;
    document.sections.forEach((sec, idx) => {
        typeCounts[sec.type] += 1;
        const anchor = `sec-${idx + 1}`;
        const citation = sec.citation?.trim() || null;
        const callout = sec.callout?.trim() || null;
        const citationAnchor = findGlossaryAnchor(sec.heading, citation);
        const pageEstimate = Math.floor(idx / sectionsPerPageEst) + 1;
        toc.push({
            heading: sec.heading,
            anchor,
            type: sec.type,
            citation,
            page_estimate: pageEstimate,
        });
        renderedSections.push({
            anchor,
            index: idx + 1,
            heading: sec.heading,
            type: sec.type,
            type_label: TYPE_LABELS[sec.type],
            html: renderMarkdownSafe(sec.content_markdown),
            citation,
            citation_anchor: citationAnchor,
            callout,
            has_callout: Boolean(callout),
            is_definition: sec.type === 'definition',
            is_example: sec.type === 'example',
            is_aside: sec.type === 'aside',
            is_correction: sec.type === 'correction',
            is_continuation: sec.type === 'continuation',
        });
    });
    // Build paginated Cornell sheets following Prompts/PDF Generator.txt (CSS-only page breaks)
    const cornellEntries = document.sections.map((sec, idx) => {
        const rendered = renderedSections[idx];
        const hasMarkdownTable = /^\|.+\|\s*\r?\n\|[\s:|-]+\|/m.test(sec.content_markdown);
        const parsed = parseCornellContent(sec.content_markdown);
        return {
            anchor: rendered.anchor,
            circled_num: toCircledNum(idx + 1),
            heading: sec.heading,
            cue: sec.heading,
            type: sec.type,
            type_label: TYPE_LABELS[sec.type],
            citation: rendered.citation,
            citation_anchor: rendered.citation_anchor,
            callout: rendered.callout,
            has_callout: rendered.has_callout,
            bullets: hasMarkdownTable ? [] : parsed.bullets,
            adv_dis_lines: hasMarkdownTable ? [] : parsed.adv_dis_lines,
            has_adv_dis: !hasMarkdownTable && parsed.adv_dis_lines.length > 0,
            diagram_descriptions: parsed.diagram_descriptions,
            mermaid_diagrams: parsed.mermaid_diagrams,
            has_mermaid: parsed.mermaid_diagrams.length > 0,
            has_diagram: parsed.diagram_descriptions.length > 0 && parsed.mermaid_diagrams.length === 0,
            fallback_html: rendered.html,
            has_structured_bullets: !hasMarkdownTable &&
                (parsed.bullets.length > 0 ||
                    parsed.adv_dis_lines.length > 0 ||
                    parsed.diagram_descriptions.length > 0 ||
                    parsed.mermaid_diagrams.length > 0),
        };
    });
    // Pack cue+notes blocks into A4-sized pages without ever splitting a cue from its notes
    const cornellPages = [];
    const maxLinesPerPage = 24;
    let currentEntries = [];
    let currentWeight = 0;
    for (const entry of cornellEntries) {
        const weight = 2 +
            entry.bullets.length +
            entry.adv_dis_lines.length +
            (entry.has_mermaid ? 6 * entry.mermaid_diagrams.length : entry.has_diagram ? 3 : 0);
        if (currentEntries.length > 0 && currentWeight + weight > maxLinesPerPage) {
            cornellPages.push({
                page_number: cornellPages.length + 1,
                circled_page: toCircledNum(cornellPages.length + 1),
                entries: currentEntries,
                summary_topics: currentEntries.map((e) => e.heading).join(' · '),
                is_last: false,
            });
            currentEntries = [];
            currentWeight = 0;
        }
        currentEntries.push(entry);
        currentWeight += weight;
    }
    if (currentEntries.length > 0) {
        cornellPages.push({
            page_number: cornellPages.length + 1,
            circled_page: toCircledNum(cornellPages.length + 1),
            entries: currentEntries,
            summary_topics: currentEntries.map((e) => e.heading).join(' · '),
            is_last: true,
        });
    }
    // Contract rule: revision_notes with visible: false MUST NEVER appear in the rendered PDF body.
    const visibleRevisionNotes = document.revision_notes
        .filter((rn) => rn.visible === true)
        .map((rn) => rn.note);
    return {
        template_id: templateId,
        title: document.title,
        metadata: document.metadata,
        toc,
        rendered_sections: renderedSections,
        cornell_pages: cornellPages,
        glossary_sorted: glossarySorted,
        has_glossary: glossarySorted.length > 0,
        visible_revision_notes: visibleRevisionNotes,
        has_visible_revision_notes: visibleRevisionNotes.length > 0,
        stats: {
            section_count: renderedSections.length,
            glossary_count: glossarySorted.length,
            estimated_pages: Math.max(1, Math.ceil(renderedSections.length / sectionsPerPageEst)),
            type_counts: typeCounts,
        },
    };
}
//# sourceMappingURL=stageBMapFields.js.map