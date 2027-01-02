/**
 * Deterministic text, timestamp, and vector math utilities shared across Module 1.
 */
const STOP_WORDS = new Set([
    'the', 'a', 'an', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'while',
    'at', 'by', 'for', 'with', 'about', 'against', 'between', 'into', 'through',
    'during', 'before', 'after', 'above', 'below', 'to', 'from', 'up', 'down',
    'in', 'out', 'on', 'off', 'over', 'under', 'again', 'further', 'once', 'here',
    'there', 'where', 'why', 'how', 'all', 'any', 'both', 'each', 'few', 'more',
    'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same',
    'so', 'than', 'too', 'very', 's', 't', 'can', 'will', 'just', 'don', 'should',
    'now', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has',
    'had', 'do', 'does', 'did', 'that', 'this', 'these', 'those', 'it', 'its',
    'we', 'you', 'they', 'i', 'he', 'she', 'our', 'your', 'their', 'my', 'of',
    'as', 'um', 'uh', 'like', 'okay', 'ok', 'right', 'well', 'yeah', 'gonna',
    'want', 'going', 'say', 'said', 'let', 'get', 'got', 'one', 'two', 'really',
]);
export function formatTimestamp(seconds) {
    const safe = Math.max(0, Math.floor(seconds));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hrs > 0) {
        return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
export function tokenize(text) {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9\s'-]/g, ' ')
        .split(/\s+/)
        .map((t) => t.replace(/^'+|'+$/g, ''))
        .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}
export function stemLite(token) {
    if (token.length <= 4)
        return token;
    if (token.endsWith('ization'))
        return token.slice(0, -7) + 'ize';
    if (token.endsWith('tion'))
        return token.slice(0, -3) + 't';
    if (token.endsWith('ing'))
        return token.slice(0, -3);
    if (token.endsWith('ers'))
        return token.slice(0, -3);
    if (token.endsWith('ies'))
        return token.slice(0, -3) + 'y';
    if (token.endsWith('ed'))
        return token.slice(0, -2);
    if (token.endsWith('es') && token.length > 5)
        return token.slice(0, -2);
    if (token.endsWith('s') && !token.endsWith('ss'))
        return token.slice(0, -1);
    return token;
}
export function stripFillerWords(text) {
    return text
        .replace(/\b(um+|uh+|er+|ah+|hmm+)\b,?\s*/gi, '')
        .replace(/\byou know,?\s*/gi, '')
        .replace(/\bkind of\s+/gi, '')
        .replace(/\bsort of\s+/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
}
const PURE_GREETING_OR_FILLER_RE = /^(?:(?:hey|hi|hello|yo|greetings|good\s+(?:morning|afternoon|evening))\b.*|welcome\s+(?:back|everyone|guys|to(?:\s+the\s+channel|\s+this\s+video)?)(?:\s+(?:everyone|guys|folks|friends|to\s+the\s+channel|to\s+this\s+video))?|what'?s\s+up(?:\s+everyone|\s+guys)?|how(?:'s|\s+is)\s+it\s+going|hope\s+you(?:'re|\s+are)\s+doing\s+(?:well|great)|thanks?\s+for\s+watching|thank\s+you\s+(?:so\s+much\s+)?for\s+watching|see\s+you\s+(?:in\s+the\s+next(?:\s+one|\s+video)?|next\s+time|soon)|don'?t\s+forget\s+to\s+(?:like|subscribe|hit|share|comment).*|subscribe\s+to.*|like\s+and\s+subscribe.*|okay(?:\s*,?\s*(?:so|now|then))?|alright(?:\s*,?\s*(?:so|now))?|let'?s\s+(?:get\s+started|jump\s+(?:right\s+)?in|dive\s+in|move\s+(?:on|forward)|continue)|with\s+this,?\s+we(?:\s+can\s+move\s+on)?|moving\s+on(?:\s+to\s+the\s+next)?|does\s+that\s+make\s+sense|are\s+you\s+with\s+me|any\s+questions|got\s+it|clear|right|bye(?:\s+everyone)?|take\s+care)[.?!,\s]*$/i;
const LEADING_FILLER_CLAUSE_RE = /^(?:(?:hey|hi|hello|welcome(?:\s+back)?)\s+(?:everyone|guys|all|folks|friends|to\s+the\s+channel|to\s+this\s+video)[,!.\s]*|(?:how(?:'s|\s+is)\s+it\s+going|hope\s+you(?:'re|\s+are)\s+doing\s+(?:well|great))[?!.,\s]*|(?:okay|ok|alright|so|now|well|right|yeah|great|awesome|cool)\s*[?!.,]+\s*|(?:let'?s\s+move\s+(?:forward|on)|moving\s+forward|with\s+this,?\s+we(?:'ll|\s+will)?|look\s+at\s+(?:the\s+)?(?:next\s+part|runtime\s+behavior)|in\s+this\s+video,?\s+(?:we(?:'ll|\s+will)|i(?:'ll|\s+will)))[,!.\s]*)+/i;
/**
 * True when a sentence (or every sentence inside a short string) is pure conversational
 * greeting, sign-off, channel promo, or transition chatter carrying zero instructional content.
 */
export function isFillerOrGreetingSentence(text) {
    const cleaned = stripFillerWords(text).replace(/\s+/g, ' ').trim();
    if (!cleaned)
        return true;
    if (PURE_GREETING_OR_FILLER_RE.test(cleaned))
        return true;
    // Handle multi-sentence strings passed to the helper (e.g. "Thanks for watching! Don't forget to subscribe.")
    const parts = cleaned.split(/(?<=[.?!])\s+/).filter(Boolean);
    if (parts.length > 1) {
        return parts.every((p) => isFillerOrGreetingSentence(p));
    }
    // After stripping leading greeting/transition clauses and promo phrases, check if anything substantive remains
    const remainder = cleaned
        .replace(LEADING_FILLER_CLAUSE_RE, '')
        .replace(/\b(?:please\s+)?(?:don'?t\s+forget\s+to\s+)?(?:like|share|subscribe|hit\s+the\s+bell|comment\s+below|check\s+the\s+link)\b[^.?!]*/gi, '')
        .replace(/\b(?:thanks?|thank\s+you)\s+(?:so\s+much\s+)?for\s+watching\b[^.?!]*/gi, '')
        .replace(/\bsee\s+you\s+(?:in\s+the\s+next(?:\s+one|\s+video)?|next\s+time|soon)\b[^.?!]*/gi, '')
        .replace(/[.?!,:;\-\s]+/g, ' ')
        .trim();
    if (!remainder)
        return true;
    const substantiveTokens = tokenize(remainder);
    return substantiveTokens.length === 0;
}
/**
 * Strip leading greeting / transition fragments from a sentence while keeping substantive content intact.
 */
export function stripLeadingConversationalFiller(text) {
    let out = stripFillerWords(text).replace(/\s+/g, ' ').trim();
    // Repeat up to 3 times to peel stacked openers like "Hello everyone, how's it going? Okay, let's move forward."
    for (let i = 0; i < 3; i++) {
        const next = out.replace(LEADING_FILLER_CLAUSE_RE, '').trim();
        if (next === out)
            break;
        out = next;
    }
    return out;
}
/**
 * Check whether a proposed heading looks like a raw transcript opening / transition fragment.
 */
export function isTranscriptFragmentHeading(heading) {
    const h = heading.trim();
    if (!h)
        return true;
    if (/^(?:okay|ok|alright|so|well|hey|hi|hello|yeah|right|now|um|uh)\b[?!.,\s]/i.test(h))
        return true;
    if (/\blet'?s\s+(?:move\s+(?:on|forward)|jump\s+in|dive\s+in|get\s+started)\b/i.test(h))
        return true;
    if (/\bwith\s+this,?\s+we\b/i.test(h))
        return true;
    if (/\b(?:how(?:'s|\s+is)\s+it\s+going|thank\s+you|see\s+you)\b/i.test(h))
        return true;
    // Truncated clause ending on a bare pronoun/conjunction/preposition
    if (/\b(?:we|i|you|they|the|a|an|and|or|to|of|in|on|with|for|that|this|is|are|was|were)$/i.test(h))
        return true;
    return false;
}
/**
 * Clean transcript text before sending to Stage 4 synthesis LLM:
 * strips verbal fillers and collapses immediate consecutive duplicate words ("the the" -> "the").
 * Original `raw_text` remains untouched on `LecturePage` for Stage 7 drift auditing.
 */
export function normalizeTranscriptForPrompt(text) {
    const stripped = stripFillerWords(text);
    const collapsed = stripped
        .replace(/\b([a-zA-Z0-9']+)(\s+\1\b)+/gi, '$1')
        .replace(/\s{2,}/g, ' ')
        .trim();
    // Filter out pure greeting/sign-off/transition sentences before spending LLM tokens on them
    const sentences = collapsed.split(/(?<=[.?!])\s+/).filter(Boolean);
    if (sentences.length > 1) {
        const kept = sentences
            .filter((s) => !isFillerOrGreetingSentence(s))
            .map((s) => stripLeadingConversationalFiller(s))
            .filter(Boolean);
        if (kept.length > 0)
            return kept.join(' ');
        return '';
    }
    if (isFillerOrGreetingSentence(collapsed))
        return '';
    return stripLeadingConversationalFiller(collapsed);
}
/**
 * Deterministic hashed bag-of-words + bigram dense embedding (no external API needed).
 * L2-normalized so dot product equals cosine similarity.
 */
export function computeDeterministicEmbedding(text, dim = 256) {
    const vec = new Array(dim).fill(0);
    const rawTokens = tokenize(text).map(stemLite);
    if (rawTokens.length === 0)
        return vec;
    const addFeature = (feat, weight) => {
        let hash = 2166136261;
        for (let i = 0; i < feat.length; i++) {
            hash ^= feat.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }
        const idx = Math.abs(hash) % dim;
        const sign = (hash & 1) === 0 ? 1 : -1;
        vec[idx] += sign * weight;
    };
    for (let i = 0; i < rawTokens.length; i++) {
        addFeature(`u:${rawTokens[i]}`, 1.0);
        if (i < rawTokens.length - 1) {
            addFeature(`b:${rawTokens[i]}_${rawTokens[i + 1]}`, 0.7);
        }
    }
    let normSq = 0;
    for (let i = 0; i < dim; i++)
        normSq += vec[i] * vec[i];
    const norm = Math.sqrt(normSq);
    if (norm > 0) {
        for (let i = 0; i < dim; i++)
            vec[i] /= norm;
    }
    return vec;
}
export function cosineSimilarity(a, b) {
    const len = Math.min(a.length, b.length);
    if (len === 0)
        return 0;
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < len; i++) {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
    }
    if (na === 0 || nb === 0)
        return 0;
    return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
export function averageVectors(vectors) {
    if (vectors.length === 0)
        return [];
    const dim = vectors[0].length;
    const out = new Array(dim).fill(0);
    for (const v of vectors) {
        for (let i = 0; i < dim; i++)
            out[i] += v[i] ?? 0;
    }
    for (let i = 0; i < dim; i++)
        out[i] /= vectors.length;
    return out;
}
export function tokenOverlapRatio(claim, source) {
    const claimTokens = new Set(tokenize(claim).map(stemLite));
    const sourceTokens = new Set(tokenize(source).map(stemLite));
    if (claimTokens.size === 0 || sourceTokens.size === 0)
        return 0;
    let hits = 0;
    for (const t of claimTokens) {
        if (sourceTokens.has(t))
            hits++;
    }
    return hits / claimTokens.size;
}
export function extractKeywords(text, maxKeywords = 6) {
    const counts = new Map();
    for (const token of tokenize(text)) {
        counts.set(token, (counts.get(token) ?? 0) + 1);
    }
    return [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, maxKeywords)
        .map(([w]) => w);
}
export function slugify(text) {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 64) || 'lecture';
}
//# sourceMappingURL=utils.js.map