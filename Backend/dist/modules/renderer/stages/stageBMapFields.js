import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
marked.setOptions({
    gfm: true,
    breaks: true,
});
const SANITIZE_OPTIONS = {
    allowedTags: [
        'p', 'br', 'strong', 'b', 'em', 'i', 'u', 'code', 'pre',
        'ul', 'ol', 'li', 'blockquote', 'h3', 'h4', 'h5', 'h6',
        'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'a', 'span',
    ],
    allowedAttributes: {
        a: ['href', 'title'],
        code: ['class'],
        span: ['class'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    disallowedTagsMode: 'discard',
};
const TYPE_LABELS = {
    definition: 'Definition',
    example: 'Worked Example',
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
    return sanitizeHtml(rawHtml, SANITIZE_OPTIONS);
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
        example: 0,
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