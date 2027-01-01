import {
  PageNoteSchema,
  type ConceptIndexEntry,
  type CorrectionCandidate,
  type DriftFinding,
  type HeadingType,
  type LecturePage,
  type PageHeading,
  type PageNote,
  type ProposedConcept,
  type RetrievalContext,
  type StageCostLog,
} from './types.js';
import {
  CONFLICT_RESOLVER_SYSTEM_PROMPT,
  DIAGRAM_SPECIALIST_SYSTEM_PROMPT,
  NOTES_WORKER_SYSTEM_PROMPT,
} from './prompts/notesWorkerPrompt.js';
import {
  buildFallbackMermaidCode,
  sanitizeMermaidCode,
  WorkerConceptBlockSchema,
  type ConceptHintItem,
  type ConflictResolution,
  type DiagramDetail,
  type FlaggedConflict,
  type WorkerConceptBlock,
} from './workerTypes.js';
import {
  computeDeterministicEmbedding,
  extractKeywords,
  formatTimestamp,
  normalizeTranscriptForPrompt,
  stripFillerWords,
  tokenOverlapRatio,
} from './utils.js';

/**
 * Thrown on transient upstream LLM failures (429, 5xx, timeouts) when `strictCheckpoint` is enabled,
 * so the orchestrator can persist the per-page checkpoint and pause instead of silently degrading.
 */
export class RetryableLLMError extends Error {
  constructor(
    message: string,
    public readonly stage: string,
    public readonly statusCode?: number
  ) {
    super(message);
    this.name = 'RetryableLLMError';
  }
}

/**
 * Build a compact summary of Page N-1 instead of dumping full indented JSON boilerplate.
 */
export function formatPreviousPageSummary(note: PageNote): string {
  const headingsList = note.headings
    .map((h) => `- (${h.type}) ${h.heading}`)
    .join('\n');
  const conceptIds = [
    ...new Set(
      note.headings.flatMap((h) => [
        ...h.links.map((l) => l.concept_id),
        ...(h.supersedes?.target_kind === 'concept' ? [h.supersedes.target] : []),
      ])
    ),
  ];
  const tailHeadings = note.headings.slice(-2);
  const tailExcerpt = tailHeadings
    .map((h) => `### ${h.heading}\n${h.content_markdown.trim().slice(0, 400)}`)
    .join('\n');

  const lines = [`Page ${note.page_number} headings:\n${headingsList}`];
  if (conceptIds.length > 0) {
    lines.push(`Referenced concepts: ${conceptIds.join(', ')}`);
  }
  if (tailExcerpt) {
    lines.push(`Recent notes:\n${tailExcerpt}`);
  }
  return lines.join('\n');
}

export interface BoundaryClassificationInput {
  beforeText: string;
  afterText: string;
  cohesionScore: number;
}

export interface BoundaryClassificationOutput {
  isTopicChange: boolean;
  confidence: number;
  reason: string;
}

export interface SynthesisInput {
  page: LecturePage;
  correctionCandidates: CorrectionCandidate[];
  retrievalContext: RetrievalContext;
  allActiveConcepts: ConceptIndexEntry[];
}

export interface CitationVerificationInput {
  claimText: string;
  relation: string;
  citedText: string;
  citedLabel: string;
}

export interface CitationVerificationOutput {
  supported: boolean;
  confidence: number;
  reason: string;
}

export interface CheckpointAuditInput {
  pageRange: [number, number];
  rawTranscriptSpan: string;
  accumulatedNotesMarkdown: string;
}

export interface WorkerNoteCallInput {
  page_number: number;
  transcript_segment: string;
  bridge_context: string;
  concept_index_hits: ConceptHintItem[];
  correction_hints: CorrectionCandidate[];
}

export interface DiagramSpecialistInput {
  transcript_segment: string;
  hint: string;
}

export interface LLMProvider {
  readonly mode: 'openrouter_free' | 'openrouter' | 'deterministic_local';
  embed(text: string, stage: string): Promise<number[]>;
  classifyBoundary(input: BoundaryClassificationInput): Promise<BoundaryClassificationOutput>;
  synthesizePage(input: SynthesisInput): Promise<PageNote>;
  verifyCitation(input: CitationVerificationInput): Promise<CitationVerificationOutput>;
  auditCheckpoint(input: CheckpointAuditInput): Promise<DriftFinding[]>;
  runWorkerNoteCall(input: WorkerNoteCallInput): Promise<WorkerConceptBlock[]>;
  runDiagramSpecialist?(input: DiagramSpecialistInput): Promise<DiagramDetail | null>;
  resolveConflictsBatch?(conflicts: FlaggedConflict[]): Promise<ConflictResolution[]>;
  getCostLogs(): StageCostLog[];
  getTotalCalls(): number;
}

/**
 * Defensively normalize worker LLM JSON responses (accepts top-level array, `{ blocks: [...] }`,
 * `{ concepts: [...] }`, `{ notes: [...] }`, or single block object).
 */
export function normalizeWorkerBlocksResponse(
  raw: unknown,
  fallbackPageNumber: number
): WorkerConceptBlock[] | null {
  let list: unknown[] | null = null;
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.blocks)) list = obj.blocks;
    else if (Array.isArray(obj.concepts)) list = obj.concepts;
    else if (Array.isArray(obj.items)) list = obj.items;
    else if (Array.isArray(obj.headings)) list = obj.headings;
    else if (Array.isArray(obj.sections)) list = obj.sections;
    else if (obj.topic || obj.cue || Array.isArray(obj.notes)) list = [obj];
  }

  if (!list || list.length === 0) return null;

  const blocks: WorkerConceptBlock[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    const topic =
      pickString(b, ['topic', 'heading', 'title', 'name', 'concept']) ??
      `Page ${fallbackPageNumber} — Concept ${i + 1}`;
    const cue = pickString(b, ['cue', 'question', 'prompt']) ?? `${topic} — how?`;

    const rawNotes = Array.isArray(b.notes)
      ? b.notes
      : typeof b.content_markdown === 'string'
        ? b.content_markdown.split('\n').filter((l) => l.trim().length > 0)
        : typeof b.content === 'string'
          ? b.content.split('\n').filter((l) => l.trim().length > 0)
          : [];

    const notes = rawNotes
      .map((n) => {
        if (typeof n === 'string' && n.trim()) return n.trim();
        if (n && typeof n === 'object') {
          const no = n as Record<string, unknown>;
          const txt = pickString(no, ['text', 'note', 'point', 'bullet']);
          if (txt) return { text: txt, uncertain: Boolean(no.uncertain) };
        }
        return null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (notes.length === 0) continue;

    const diagramPresent = Boolean(b.diagram_present);
    const diagramDesc =
      typeof b.diagram_description === 'string' && b.diagram_description.trim()
        ? b.diagram_description.trim()
        : null;
    const keyTerms = Array.isArray(b.key_terms)
      ? b.key_terms.filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
      : extractKeywords(`${topic} ${notes.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')}`, 4);

    const parsed = WorkerConceptBlockSchema.safeParse({
      topic,
      cue,
      notes,
      diagram_present: diagramPresent,
      diagram_description: diagramPresent ? diagramDesc : null,
      key_terms: keyTerms,
    });
    if (parsed.success) blocks.push(parsed.data);
  }

  return blocks.length > 0 ? blocks : null;
}

export const STAGE4_SYSTEM_PROMPT = `You are a fast, diligent student transcribing and organizing a lecture in real time — NOT a summarizer.

Hard rules:
- Preserve definitions and formulas near-verbatim.
- Preserve worked examples step by step (never collapse to "an example was given").
- Preserve instructor emphasis and asides ("this will be on the exam", repeated points, distinctive phrasing).
- You may compress only filler ("um", "uh", "like"), false starts, pure repetition, and administrative chatter.
- For every content unit, decide using Stage 2 correction hints and Stage 3 context:
  - "new_topic" -> open a fresh heading
  - "continuation" -> append to the current open section
  - "elaboration" -> write the note AND link to an explicit concept_id (never vague "as mentioned earlier")
  - "correction" -> propose a supersession referencing an explicit concept_id or page_number with reason
- Output strictly valid JSON (no markdown fences) matching this exact schema:
{"page_number":1,"timestamp_range":[0,60],"headings":[{"heading":"Short Title","type":"new_topic|continuation|elaboration|correction","section_kind":"definition|example|aside|correction|continuation","callout":null,"content_markdown":"Markdown notes","citation_ts":"00:00","links":[{"concept_id":"c_0001","relation":"elaborates|references|supersedes|builds_on","citation_ts":"00:00"}],"supersedes":null}],"proposed_concepts":[{"title":"Term","description":"Definition","keywords":["kw"],"tags":["definition"],"importance":0.8}]}`;

const VALID_HEADING_TYPES = new Set<HeadingType>([
  'new_topic',
  'continuation',
  'elaboration',
  'correction',
]);
const VALID_SECTION_KINDS = new Set([
  'definition',
  'example',
  'aside',
  'correction',
  'continuation',
]);
const VALID_RELATIONS = new Set(['elaborates', 'references', 'supersedes', 'builds_on']);

function pickString(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === 'string' && val.trim().length > 0) return val.trim();
  }
  return undefined;
}

/**
 * Defensively normalize free-model LLM JSON responses into our exact PageNote shape
 * before strict Zod validation (handles common synonym keys and markdown-wrapped output).
 */
export function normalizePageNoteResponse(raw: unknown, page: LecturePage): PageNote | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawHeadings = Array.isArray(obj.headings)
    ? obj.headings
    : Array.isArray(obj.sections)
      ? obj.sections
      : Array.isArray(obj.notes)
        ? obj.notes
        : [];

  if (rawHeadings.length === 0) return null;

  const fallbackTs = formatTimestamp(page.start_ts);
  const headings: PageHeading[] = [];

  for (let i = 0; i < rawHeadings.length; i++) {
    const item = rawHeadings[i];
    if (!item || typeof item !== 'object') continue;
    const h = item as Record<string, unknown>;

    const heading =
      pickString(h, ['heading', 'title', 'name', 'section_title', 'topic', 'header']) ??
      `Page ${page.page_number} — Part ${i + 1}`;
    const contentMarkdown = pickString(h, [
      'content_markdown',
      'content',
      'markdown',
      'body',
      'text',
      'notes',
      'summary',
    ]);
    if (!contentMarkdown) continue;

    const rawType = (
      pickString(h, ['type', 'heading_type', 'category', 'change_type', 'kind']) ?? ''
    ).toLowerCase();
    const rawKind = (pickString(h, ['section_kind', 'kind', 'category']) ?? rawType).toLowerCase();

    const type: HeadingType = VALID_HEADING_TYPES.has(rawType as HeadingType)
      ? (rawType as HeadingType)
      : rawType.includes('correct')
        ? 'correction'
        : rawType.includes('elab') || rawType.includes('example')
          ? 'elaboration'
          : rawType.includes('cont')
            ? 'continuation'
            : i === 0
              ? 'new_topic'
              : 'continuation';

    const section_kind = VALID_SECTION_KINDS.has(rawKind)
      ? (rawKind as PageHeading['section_kind'])
      : undefined;

    const links = Array.isArray(h.links)
      ? h.links
          .map((l) => {
            if (!l || typeof l !== 'object') return null;
            const lo = l as Record<string, unknown>;
            const concept_id = pickString(lo, ['concept_id', 'target', 'id']);
            if (!concept_id) return null;
            const rel = (pickString(lo, ['relation', 'type']) ?? 'references').toLowerCase();
            return {
              concept_id,
              relation: (VALID_RELATIONS.has(rel) ? rel : 'references') as PageHeading['links'][number]['relation'],
              citation_ts: pickString(lo, ['citation_ts', 'timestamp', 'ts']) ?? fallbackTs,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
      : [];

    let supersedes: PageHeading['supersedes'] = null;
    if (h.supersedes && typeof h.supersedes === 'object') {
      const s = h.supersedes as Record<string, unknown>;
      const target = pickString(s, ['target', 'concept_id', 'page']);
      const reason = pickString(s, ['reason', 'note']) ?? 'Updated by instructor.';
      if (target) {
        supersedes = {
          target,
          target_kind: s.target_kind === 'page' ? 'page' : 'concept',
          reason,
        };
      }
    }

    headings.push({
      heading,
      type,
      section_kind,
      callout: typeof h.callout === 'string' && h.callout.trim() ? h.callout.trim() : null,
      content_markdown: contentMarkdown,
      citation_ts: pickString(h, ['citation_ts', 'timestamp', 'ts']) ?? fallbackTs,
      links,
      supersedes,
    });
  }

  if (headings.length === 0) return null;

  const proposed_concepts: ProposedConcept[] = Array.isArray(obj.proposed_concepts)
    ? obj.proposed_concepts
        .map((c) => {
          if (!c || typeof c !== 'object') return null;
          const co = c as Record<string, unknown>;
          const title = pickString(co, ['title', 'term', 'name']);
          const description = pickString(co, ['description', 'definition', 'summary']);
          if (!title || !description) return null;
          return {
            title,
            description,
            keywords: Array.isArray(co.keywords)
              ? co.keywords.filter((k): k is string => typeof k === 'string')
              : [],
            tags: Array.isArray(co.tags)
              ? co.tags.filter((t): t is string => typeof t === 'string')
              : [],
            importance:
              typeof co.importance === 'number' && Number.isFinite(co.importance)
                ? Math.max(0, Math.min(1, co.importance))
                : 0.5,
            evolves_concept_id:
              typeof co.evolves_concept_id === 'string' ? co.evolves_concept_id : null,
            evolution_change:
              typeof co.evolution_change === 'string' ? co.evolution_change : null,
            linked_concepts: Array.isArray(co.linked_concepts)
              ? co.linked_concepts.filter((id): id is string => typeof id === 'string')
              : [],
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
    : [];

  const candidate = {
    page_number: page.page_number,
    timestamp_range: [page.start_ts, page.end_ts] as [number, number],
    headings,
    proposed_concepts,
  };

  const parsed = PageNoteSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

class CostTracker {
  private byStage = new Map<string, StageCostLog>();
  private totalCalls = 0;

  constructor(private readonly maxCalls: number) {}

  record(
    stage: string,
    estimatedTokens: number,
    costPer1kTokens: number,
    cachedTokens = 0
  ): void {
    if (this.totalCalls >= this.maxCalls) {
      throw new Error(
        `LLM cost ceiling reached (${this.maxCalls} calls max). Aborting further model calls.`
      );
    }
    this.totalCalls += 1;
    const existing = this.byStage.get(stage) ?? {
      stage,
      calls: 0,
      estimated_tokens: 0,
      cached_tokens: 0,
      estimated_cost_usd: 0,
    };
    existing.calls += 1;
    existing.estimated_tokens += estimatedTokens;
    existing.cached_tokens = (existing.cached_tokens ?? 0) + cachedTokens;
    existing.estimated_cost_usd = Number(
      (existing.estimated_cost_usd + (estimatedTokens / 1000) * costPer1kTokens).toFixed(6)
    );
    this.byStage.set(stage, existing);
  }

  addCachedTokens(stage: string, cachedTokens: number): void {
    if (cachedTokens <= 0) return;
    const existing = this.byStage.get(stage);
    if (existing) {
      existing.cached_tokens = (existing.cached_tokens ?? 0) + cachedTokens;
    }
  }

  getLogs(): StageCostLog[] {
    return [...this.byStage.values()];
  }

  getTotalCalls(): number {
    return this.totalCalls;
  }
}

function classifySentenceKind(text: string): 'definition' | 'example' | 'aside' | 'correction' | 'continuation' {
  const lower = text.toLowerCase();
  if (
    /\b(exam|midterm|final|quiz|important|remember this|note that|don't forget|will be on the|aside|tip)\b/.test(
      lower
    )
  ) {
    return 'aside';
  }
  if (
    /\b(for example|let's work through|worked example|suppose|consider|step 1|step one|problem:|calculate|solve|evaluate)\b/.test(
      lower
    )
  ) {
    return 'example';
  }
  if (
    /\b(is defined as|we define|definition|theorem|lemma|corollary|formula|rule states|equals|=|d\/dx|∫|∑|→)\b/.test(
      lower
    )
  ) {
    return 'definition';
  }
  return 'continuation';
}

function inferHeadingTitle(text: string, fallbackPage: number, kind: string): string {
  const cleaned = stripFillerWords(text)
    .replace(/^(now|so|next|today|first|second|finally),?\s+/i, '')
    .trim();

  // Check for explicit "X is defined as" / "the X rule"
  const defMatch = cleaned.match(/^([A-Z][A-Za-z0-9\s\-]{2,42}?)\s+(?:is defined as|states that|means|refers to|is the)\b/);
  if (defMatch?.[1]) {
    const suffix = kind === 'definition' ? ' — Definition' : kind === 'example' ? ' — Example' : '';
    return `${defMatch[1].trim()}${suffix}`;
  }

  const words = cleaned.replace(/[.?!,:;]+$/g, '').split(/\s+/).slice(0, 7).join(' ');
  if (words.length >= 4) {
    const label = words.charAt(0).toUpperCase() + words.slice(1);
    if (kind === 'example' && !/example/i.test(label)) return `Worked Example: ${label}`;
    if (kind === 'aside' && !/exam|note|aside/i.test(label)) return `Instructor Aside: ${label}`;
    if (kind === 'definition' && !/definition|rule|formula/i.test(label)) return `${label} (Definition)`;
    return label;
  }
  return `Page ${fallbackPage} Notes`;
}

function detectCallout(text: string): string | null {
  const lower = text.toLowerCase();
  if (/\b(on the exam|exam-relevant|midterm|final exam|on the test|will be tested)\b/.test(lower)) {
    return 'exam-relevant';
  }
  if (/\b(common mistake|watch out|careful|pitfall|don't confuse)\b/.test(lower)) {
    return 'common-pitfall';
  }
  if (/\b(key takeaway|most important|remember this|crucial)\b/.test(lower)) {
    return 'key-takeaway';
  }
  return null;
}

/**
 * Deterministic, zero-API-key provider implementing the exact same contracts as an LLM provider.
 * Preserves verbatim definitions, formulas, worked examples, and instructor asides.
 */
export class DeterministicLocalProvider implements LLMProvider {
  readonly mode = 'deterministic_local' as const;
  private tracker: CostTracker;

  constructor(maxLlmCalls = 150) {
    this.tracker = new CostTracker(maxLlmCalls);
  }

  async embed(text: string, _stage: string): Promise<number[]> {
    return computeDeterministicEmbedding(text, 256);
  }

  async classifyBoundary(input: BoundaryClassificationInput): Promise<BoundaryClassificationOutput> {
    this.tracker.record('stage1_boundary_classifier', 120, 0);
    const transitionCue =
      /\b(now let's move on|moving on|next topic|next up|second part|now let's talk about|switching to|let's turn to|on the other hand|another important concept)\b/i.test(
        input.afterText.slice(0, 180)
      );
    const isTopicChange = transitionCue || input.cohesionScore < 0.28;
    const confidence = transitionCue
      ? Math.min(0.95, 0.78 + (1 - input.cohesionScore) * 0.2)
      : Number(Math.max(0.35, 1 - input.cohesionScore).toFixed(3));

    return {
      isTopicChange,
      confidence: Number(confidence.toFixed(3)),
      reason: transitionCue
        ? 'Detected explicit topic-transition cue combined with cohesion drop.'
        : isTopicChange
          ? `Lexical cohesion dropped to ${input.cohesionScore.toFixed(2)} (< 0.28).`
          : `Lexical cohesion ${input.cohesionScore.toFixed(2)} suggests continuation.`,
    };
  }

  async synthesizePage(input: SynthesisInput): Promise<PageNote> {
    const { page, correctionCandidates, retrievalContext, allActiveConcepts } = input;
    this.tracker.record('stage4_synthesis', Math.max(200, Math.ceil(page.raw_text.length / 4)), 0);

    const sentences = page.sentence_units;
    const headings: PageHeading[] = [];
    const proposedConcepts: ProposedConcept[] = [];

    // Group contiguous sentences by inferred section kind while keeping corrections distinct
    const groups: Array<{
      kind: 'definition' | 'example' | 'aside' | 'correction' | 'continuation';
      sentences: typeof sentences;
      correction?: CorrectionCandidate;
    }> = [];

    const correctionByIdx = new Map<number, CorrectionCandidate>();
    for (const c of correctionCandidates) {
      correctionByIdx.set(c.sentence_index, c);
    }

    for (const s of sentences) {
      const corr = correctionByIdx.get(s.index);
      const kind = corr ? 'correction' : classifySentenceKind(s.text);
      const prev = groups[groups.length - 1];
      if (!corr && prev && prev.kind === kind && prev.sentences.length < 6) {
        prev.sentences.push(s);
      } else {
        groups.push({ kind, sentences: [s], correction: corr });
      }
    }

    const bestConceptHit = retrievalContext.concept_hits[0];
    const hasConfidentConcept =
      bestConceptHit && bestConceptHit.similarity >= 0.22 && allActiveConcepts.length > 0;

    for (let gIdx = 0; gIdx < groups.length; gIdx++) {
      const group = groups[gIdx];
      const cleanedLines = group.sentences.map((s) => stripFillerWords(s.text)).filter(Boolean);
      const combinedText = cleanedLines.join(' ');
      const firstTs = formatTimestamp(group.sentences[0].start_ts);
      const callout = detectCallout(combinedText);

      // Build near-verbatim markdown preserving formulas, steps, and emphasis
      const contentMarkdown =
        group.kind === 'example'
          ? cleanedLines.map((line, i) => `${i + 1}. ${line}`).join('\n')
          : group.kind === 'aside'
            ? `> **Instructor Note:** ${combinedText}`
            : group.kind === 'definition'
              ? cleanedLines.map((line) => `- ${line}`).join('\n')
              : cleanedLines.join(' ');

      if (group.kind === 'correction' && group.correction) {
        // Match against existing active concepts by overlap with reparandum or repair span
        let targetConcept: ConceptIndexEntry | null = null;
        let bestOverlap = 0;
        const probe = `${group.correction.reparandum_span} ${group.correction.repair_span}`;
        for (const concept of allActiveConcepts) {
          const score = tokenOverlapRatio(probe, `${concept.title} ${concept.description}`);
          if (score > bestOverlap) {
            bestOverlap = score;
            targetConcept = concept;
          }
        }

        const headingTitle = targetConcept
          ? `Correction: ${targetConcept.title}`
          : `Correction (Page ${page.page_number}, ${firstTs})`;

        const targetRef = targetConcept && bestOverlap >= 0.15
          ? {
              target: targetConcept.concept_id,
              target_kind: 'concept' as const,
              reason: `Self-repair detected via cue "${group.correction.cue_phrase}" updating prior statement.`,
              cue_phrase: group.correction.cue_phrase,
              reparandum_span: group.correction.reparandum_span,
              repair_span: group.correction.repair_span,
            }
          : {
              target: String(Math.max(1, page.page_number - 1)),
              target_kind: 'page' as const,
              reason: `Self-repair detected via cue "${group.correction.cue_phrase}" in live lecture flow.`,
              cue_phrase: group.correction.cue_phrase,
              reparandum_span: group.correction.reparandum_span,
              repair_span: group.correction.repair_span,
            };

        headings.push({
          heading: headingTitle,
          type: 'correction',
          section_kind: 'correction',
          callout: callout ?? 'correction',
          content_markdown: `**Superseded statement:** "${stripFillerWords(group.correction.reparandum_span)}"\n\n**Corrected statement (${group.correction.cue_phrase}):** ${stripFillerWords(group.correction.repair_span)}`,
          citation_ts: firstTs,
          links:
            targetRef.target_kind === 'concept'
              ? [
                  {
                    concept_id: targetRef.target,
                    relation: 'supersedes',
                    citation_ts: firstTs,
                    target_page: targetConcept?.first_page,
                  },
                ]
              : [],
          supersedes: targetRef,
        });

        if (targetRef.target_kind === 'concept' && targetConcept) {
          proposedConcepts.push({
            title: `${targetConcept.title} (Corrected)`,
            description: stripFillerWords(group.correction.repair_span),
            keywords: extractKeywords(group.correction.repair_span, 5),
            tags: [...targetConcept.tags],
            importance: Math.max(targetConcept.importance, 0.8),
            evolves_concept_id: targetConcept.concept_id,
            evolution_change: `Superseded on Page ${page.page_number}: ${stripFillerWords(group.correction.repair_span)}`,
            linked_concepts: [targetConcept.concept_id],
          });
        }
        continue;
      }

      const overlapWithBest =
        hasConfidentConcept && bestConceptHit
          ? tokenOverlapRatio(combinedText, `${bestConceptHit.concept.title} ${bestConceptHit.concept.description}`)
          : 0;

      const isElaboration =
        page.page_number > 1 &&
        Boolean(hasConfidentConcept) &&
        overlapWithBest >= 0.18 &&
        (group.kind === 'example' || group.kind === 'continuation');

      const headingType =
        isElaboration
          ? 'elaboration'
          : gIdx === 0 && page.page_number > 1 && retrievalContext.previous_page_note && group.kind === 'continuation'
            ? 'continuation'
            : group.kind === 'definition' || gIdx === 0
              ? 'new_topic'
              : 'continuation';

      const headingTitle = inferHeadingTitle(combinedText, page.page_number, group.kind);
      const links =
        isElaboration && bestConceptHit
          ? [
              {
                concept_id: bestConceptHit.concept.concept_id,
                relation: 'elaborates' as const,
                citation_ts: firstTs,
                target_page: bestConceptHit.concept.first_page,
              },
            ]
          : [];

      headings.push({
        heading: headingTitle,
        type: headingType,
        section_kind: group.kind,
        callout,
        content_markdown: contentMarkdown,
        citation_ts: firstTs,
        links,
        supersedes: null,
      });

      if (group.kind === 'definition' || (headingType === 'new_topic' && combinedText.length > 40)) {
        proposedConcepts.push({
          title: headingTitle.replace(/\s*\(Definition\)\s*$/i, '').replace(/\s*—\s*Definition\s*$/i, ''),
          description: combinedText.slice(0, 320),
          keywords: extractKeywords(combinedText, 6),
          tags: [group.kind],
          importance: callout === 'exam-relevant' ? 0.95 : group.kind === 'definition' ? 0.8 : 0.55,
          evolves_concept_id: null,
          evolution_change: null,
          linked_concepts: links.map((l) => l.concept_id),
        });
      }
    }

    if (headings.length === 0) {
      headings.push({
        heading: `Page ${page.page_number} Notes`,
        type: 'continuation',
        section_kind: 'continuation',
        callout: null,
        content_markdown: stripFillerWords(page.raw_text) || page.raw_text,
        citation_ts: formatTimestamp(page.start_ts),
        links: [],
        supersedes: null,
      });
    }

    return {
      page_number: page.page_number,
      headings,
      timestamp_range: [page.start_ts, page.end_ts],
      proposed_concepts: proposedConcepts,
    };
  }

  async verifyCitation(input: CitationVerificationInput): Promise<CitationVerificationOutput> {
    this.tracker.record('stage5_citation_verifier', 90, 0);
    const forward = tokenOverlapRatio(input.claimText, input.citedText);
    const reverse = tokenOverlapRatio(input.citedText, input.claimText);
    const embSim = Math.max(
      0,
      computeDeterministicEmbedding(input.claimText).reduce(
        (acc, v, i) => acc + v * computeDeterministicEmbedding(input.citedText)[i],
        0
      )
    );
    const confidence = Number(Math.min(0.99, forward * 0.4 + reverse * 0.2 + embSim * 0.4 + (input.relation === 'supersedes' ? 0.15 : 0)).toFixed(3));
    const supported = confidence >= 0.28 || input.relation === 'supersedes';
    return {
      supported,
      confidence,
      reason: supported
        ? `Grounded against ${input.citedLabel} (lexical+semantic score ${confidence.toFixed(2)}).`
        : `Insufficient entailment with ${input.citedLabel} (score ${confidence.toFixed(2)}).`,
    };
  }

  async auditCheckpoint(input: CheckpointAuditInput): Promise<DriftFinding[]> {
    this.tracker.record('stage7_checkpoint_audit', 240, 0);
    const findings: DriftFinding[] = [];
    const rawSentences = input.rawTranscriptSpan.split(/(?<=[.?!])\s+/).filter(Boolean);
    const notesLower = input.accumulatedNotesMarkdown.toLowerCase();

    for (const s of rawSentences) {
      const lower = s.toLowerCase();
      // Check if an exam-relevant aside or explicit formula/definition was dropped
      const isExamEmphasis = /\b(on the exam|midterm|final exam|will be tested)\b/.test(lower);
      const isFormula = /[=∫∑]|d\/dx/.test(s);
      if ((isExamEmphasis || isFormula) && tokenOverlapRatio(s, notesLower) < 0.35) {
        findings.push({
          page_range: input.pageRange,
          kind: isExamEmphasis ? 'emphasis_missing' : 'formula_drift',
          description: isExamEmphasis
            ? 'Exam-relevant aside present in raw transcript was missing from accumulated notes.'
            : 'Formula or equation from raw transcript may have drifted or been omitted.',
          transcript_excerpt: s.slice(0, 240),
          suggested_fix: `Restore verbatim detail: ${stripFillerWords(s)}`,
        });
      }
    }

    return findings;
  }

  async runWorkerNoteCall(input: WorkerNoteCallInput): Promise<WorkerConceptBlock[]> {
    this.tracker.record('worker_page_synthesis', Math.max(120, Math.ceil(input.transcript_segment.length / 4)), 0);
    const sentences = input.transcript_segment
      .split(/(?<=[.?!])\s+/)
      .map((s) => stripFillerWords(s))
      .filter(Boolean);

    if (sentences.length === 0) {
      return [
        {
          topic: `Page ${input.page_number} Notes`,
          cue: `Page ${input.page_number} — summary?`,
          notes: ['(No substantive speech content detected)'],
          diagram_present: false,
          diagram_description: null,
          key_terms: [],
        },
      ];
    }

    const groups: string[][] = [];
    for (let i = 0; i < sentences.length; i += 4) {
      groups.push(sentences.slice(i, i + 4));
    }

    const diagramRe = /\b(diagram|figure|graph|waveform|bitstream|chart|plot|draw|sketch|architecture|circuit)\b/i;

    return groups.map((group, gIdx) => {
      const joined = group.join(' ');
      const kws = extractKeywords(joined, 4);
      // Reuse existing concept cue wording if a key term matches concept_index_hits
      const matchedHint = input.concept_index_hits.find((h) =>
        joined.toLowerCase().includes(h.term.toLowerCase())
      );
      const topic =
        matchedHint?.term
          ? matchedHint.term.charAt(0).toUpperCase() + matchedHint.term.slice(1)
          : inferHeadingTitle(joined, input.page_number, classifySentenceKind(joined));
      const cue = matchedHint?.cue ?? `${topic.split(' ').slice(0, 4).join(' ')} — how?`;
      const hasDiagram = diagramRe.test(joined);

      return {
        topic: topic || `Page ${input.page_number} — Part ${gIdx + 1}`,
        cue,
        notes: group.map((line) => line.replace(/\s+is\s+defined\s+as\s+/i, ' → ')),
        diagram_present: hasDiagram,
        diagram_description: hasDiagram ? `Visual referenced in: ${group[0].slice(0, 110)}` : null,
        key_terms: kws,
      };
    });
  }

  async runDiagramSpecialist(input: DiagramSpecialistInput): Promise<DiagramDetail | null> {
    this.tracker.record('diagram_specialist', 90, 0);
    const elements = extractKeywords(input.transcript_segment, 4);
    const mermaid_code = buildFallbackMermaidCode({
      diagram_description: input.hint,
      elements,
      flow: [],
    });
    return {
      diagram_description: input.hint,
      elements,
      flow: [],
      caption: input.hint.slice(0, 80),
      mermaid_code,
    };
  }

  async resolveConflictsBatch(conflicts: FlaggedConflict[]): Promise<ConflictResolution[]> {
    this.tracker.record('conflict_resolver_batch', 80 * Math.max(1, conflicts.length), 0);
    return conflicts.map((c) => ({
      conflict_id: c.conflict_id,
      action: 'supersede',
      winning_topic: c.topic_b,
      reason: `Later statement on Page ${c.page_b} updates earlier statement on Page ${c.page_a}.`,
      merged_note: c.notes_b[0],
    }));
  }

  getCostLogs(): StageCostLog[] {
    return this.tracker.getLogs();
  }

  getTotalCalls(): number {
    return this.tracker.getTotalCalls();
  }
}

/**
 * OpenAI-compatible HTTP provider using native Node fetch.
 * Automatically falls back cleanly to deterministic parsing if a single non-fatal call fails.
 */
export class OpenRouterProvider implements LLMProvider {
  readonly mode: 'openrouter_free' | 'openrouter';
  private tracker: CostTracker;
  private fallback: DeterministicLocalProvider;

  constructor(
    private readonly config: {
      apiKey: string;
      baseUrl: string;
      model: string;
      fastModel: string;
      embeddingModel: string;
      siteUrl: string;
      appName: string;
      maxLlmCalls: number;
      enablePromptCaching?: boolean;
      strictCheckpoint?: boolean;
      maxRetries?: number;
      retryBaseMs?: number;
    }
  ) {
    this.mode = config.model.includes('/free') ? 'openrouter_free' : 'openrouter';
    this.tracker = new CostTracker(config.maxLlmCalls);
    this.fallback = new DeterministicLocalProvider(config.maxLlmCalls);
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.config.apiKey}`,
    };
    if (this.config.siteUrl) headers['HTTP-Referer'] = this.config.siteUrl;
    if (this.config.appName) headers['X-Title'] = this.config.appName;
    return headers;
  }

  private buildSystemMessage(systemPrompt: string) {
    // When prompt caching is explicitly enabled (e.g., on a pinned caching-capable model),
    // mark the static system prompt block as ephemeral cacheable.
    if (this.config.enablePromptCaching) {
      return {
        role: 'system',
        content: [
          {
            type: 'text',
            text: systemPrompt,
            cache_control: { type: 'ephemeral' },
          },
        ],
      };
    }
    return { role: 'system', content: systemPrompt };
  }

  private isRetryableStatus(status: number): boolean {
    return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
  }

  private async sleep(ms: number): Promise<void> {
    if (ms <= 0) return;
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async chatJson<T>(
    stage: string,
    model: string,
    systemPrompt: string,
    userPrompt: string,
    costPer1k = 0,
    expectArray = false
  ): Promise<T> {
    const maxRetries = this.config.maxRetries ?? 3;
    const baseMs = this.config.retryBaseMs ?? 2000;
    const isFree = model.includes('/free') || model.endsWith(':free');
    const url = `${this.config.baseUrl.replace(/\/$/, '')}/chat/completions`;
    const payload: Record<string, unknown> = {
      model,
      temperature: 0,
      messages: [this.buildSystemMessage(systemPrompt), { role: 'user', content: userPrompt }],
    };
    // Avoid forcing json_object when the prompt specifies a top-level JSON array
    if (!expectArray) {
      payload.response_format = { type: 'json_object' };
    }
    const body = JSON.stringify(payload);

    let lastErr: Error | null = null;
    let lastStatus: number | undefined;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const estTokens = Math.ceil((systemPrompt.length + userPrompt.length) / 4) + 400;
      this.tracker.record(stage, estTokens, isFree ? 0 : costPer1k);

      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: this.getHeaders(),
          body,
        });

        if (!res.ok) {
          lastStatus = res.status;
          const text = await res.text();
          lastErr = new Error(`OpenRouter request failed (${res.status}): ${text.slice(0, 300)}`);

          if (this.isRetryableStatus(res.status) && attempt < maxRetries) {
            const retryAfterSec = Number(res.headers.get('retry-after'));
            const delayMs =
              Number.isFinite(retryAfterSec) && retryAfterSec > 0
                ? retryAfterSec * 1000
                : baseMs * Math.pow(2, attempt) + Math.floor(Math.random() * Math.min(250, baseMs));
            await this.sleep(delayMs);
            continue;
          }

          if (this.isRetryableStatus(res.status)) {
            throw new RetryableLLMError(lastErr.message, stage, res.status);
          }
          throw lastErr;
        }

        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          usage?: { prompt_tokens_details?: { cached_tokens?: number } };
        };

        const cachedTokens = data.usage?.prompt_tokens_details?.cached_tokens ?? 0;
        if (cachedTokens > 0) {
          this.tracker.addCachedTokens(stage, cachedTokens);
        }

        const content = data.choices?.[0]?.message?.content;
        if (!content) {
          throw new Error('OpenRouter returned empty content.');
        }
        const cleaned = content
          .trim()
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        return JSON.parse(cleaned) as T;
      } catch (err) {
        if (err instanceof RetryableLLMError) {
          throw err;
        }
        lastErr = err instanceof Error ? err : new Error(String(err));
        const isNetworkError =
          err instanceof TypeError || /timeout|fetch failed|ECONNRESET|ETIMEDOUT/i.test(lastErr.message);
        if (isNetworkError && attempt < maxRetries) {
          await this.sleep(baseMs * Math.pow(2, attempt));
          continue;
        }
        if (isNetworkError) {
          throw new RetryableLLMError(lastErr.message, stage, lastStatus);
        }
        throw lastErr;
      }
    }

    throw new RetryableLLMError(
      lastErr?.message || `OpenRouter ${stage} failed after ${maxRetries} retries.`,
      stage,
      lastStatus
    );
  }

  async embed(text: string, stage: string): Promise<number[]> {
    // OpenRouter /free route targets chat models; skip remote embedding calls unless explicitly configured
    if (!this.config.embeddingModel) {
      return computeDeterministicEmbedding(text, 256);
    }
    this.tracker.record(`${stage}_embed`, Math.max(10, Math.ceil(text.length / 4)), 0);
    try {
      const res = await fetch(`${this.config.baseUrl.replace(/\/$/, '')}/embeddings`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({
          model: this.config.embeddingModel,
          input: text.slice(0, 8000),
        }),
      });
      if (!res.ok) {
        return computeDeterministicEmbedding(text, 256);
      }
      const data = (await res.json()) as { data?: Array<{ embedding?: number[] }> };
      return data.data?.[0]?.embedding ?? computeDeterministicEmbedding(text, 256);
    } catch {
      return computeDeterministicEmbedding(text, 256);
    }
  }

  async classifyBoundary(input: BoundaryClassificationInput): Promise<BoundaryClassificationOutput> {
    try {
      return await this.chatJson<BoundaryClassificationOutput>(
        'stage1_boundary_classifier',
        this.config.fastModel,
        'Classify whether the boundary is a genuine topic change or continuation. Respond with JSON: {"isTopicChange": boolean, "confidence": number, "reason": string}.',
        `BEFORE:${input.beforeText}\nAFTER:${input.afterText}\nCOHESION:${input.cohesionScore}`,
        0
      );
    } catch (err) {
      if (this.config.strictCheckpoint && err instanceof RetryableLLMError) throw err;
      return this.fallback.classifyBoundary(input);
    }
  }

  async synthesizePage(input: SynthesisInput): Promise<PageNote> {
    const prevSummary = input.retrievalContext.previous_page_note
      ? formatPreviousPageSummary(input.retrievalContext.previous_page_note)
      : 'None (Page 1).';
    const conceptHits = input.retrievalContext.concept_hits.map((h) => ({
      concept_id: h.concept.concept_id,
      title: h.concept.title,
      description: h.concept.description.slice(0, 180),
      first_page: h.concept.first_page,
      similarity: Number(h.similarity.toFixed(3)),
    }));

    // Static-to-dynamic ordering for prompt caching readiness (no pretty-print whitespace!)
    const contextPayload: Record<string, unknown> = {
      prev: prevSummary,
      concepts: conceptHits,
      page: input.page.page_number,
      ts: [input.page.start_ts, input.page.end_ts],
    };
    if (input.retrievalContext.used_page_vector_fallback && input.retrievalContext.page_hits.length > 0) {
      contextPayload.fallback_pages = input.retrievalContext.page_hits.map((p) => ({
        p: p.page_number,
        sim: Number(p.similarity.toFixed(3)),
        text: p.text.slice(0, 360),
      }));
    }
    if (input.correctionCandidates.length > 0) {
      contextPayload.correction_hints = input.correctionCandidates;
    }
    // Most dynamic content placed last so preceding context stays cache-friendly
    contextPayload.raw_text = normalizeTranscriptForPrompt(input.page.raw_text);

    const userPrompt = JSON.stringify(contextPayload);

    try {
      const raw = await this.chatJson<unknown>(
        'stage4_synthesis',
        this.config.model,
        STAGE4_SYSTEM_PROMPT,
        userPrompt,
        0
      );
      const normalized = normalizePageNoteResponse(raw, input.page);
      if (normalized) {
        return normalized;
      }
      console.warn(
        `[stage4] OpenRouter returned non-conforming PageNote schema on page ${input.page.page_number}; falling back to deterministic synthesis.`
      );
      return this.fallback.synthesizePage(input);
    } catch (err) {
      if (this.config.strictCheckpoint && err instanceof RetryableLLMError) throw err;
      return this.fallback.synthesizePage(input);
    }
  }

  async verifyCitation(input: CitationVerificationInput): Promise<CitationVerificationOutput> {
    try {
      return await this.chatJson<CitationVerificationOutput>(
        'stage5_citation_verifier',
        this.config.fastModel,
        'Decide if the cited content genuinely supports or relates to the new claim. Respond with JSON: {"supported": boolean, "confidence": number, "reason": string}.',
        `REL:${input.relation}\nCLAIM:${input.claimText}\nCITED(${input.citedLabel}):${input.citedText}`,
        0
      );
    } catch (err) {
      if (this.config.strictCheckpoint && err instanceof RetryableLLMError) throw err;
      return this.fallback.verifyCitation(input);
    }
  }

  async auditCheckpoint(input: CheckpointAuditInput): Promise<DriftFinding[]> {
    try {
      const res = await this.chatJson<{ findings: DriftFinding[] }>(
        'stage7_checkpoint_audit',
        this.config.fastModel,
        'Compare accumulated lecture notes against the raw transcript span to catch omissions, formula drift, missing exam emphasis, or contradictions. Respond with JSON: {"findings": [{"page_range": [start, end], "kind": "omission|contradiction|formula_drift|emphasis_missing", "description": string, "transcript_excerpt": string, "suggested_fix": string}]}.',
        `RANGE:${input.pageRange.join('-')}\nRAW:${normalizeTranscriptForPrompt(input.rawTranscriptSpan).slice(0, 8000)}\nNOTES:${input.accumulatedNotesMarkdown.slice(0, 6000)}`,
        0
      );
      return Array.isArray(res.findings) ? res.findings : [];
    } catch (err) {
      if (this.config.strictCheckpoint && err instanceof RetryableLLMError) throw err;
      return this.fallback.auditCheckpoint(input);
    }
  }

  async runWorkerNoteCall(input: WorkerNoteCallInput): Promise<WorkerConceptBlock[]> {
    const userPayload: Record<string, unknown> = {
      bridge_context: input.bridge_context,
      concept_index_hits: input.concept_index_hits,
    };
    if (input.correction_hints.length > 0) {
      userPayload.correction_hints = input.correction_hints;
    }
    // Dynamic segment placed last for prompt-cache friendliness
    userPayload.transcript_segment = input.transcript_segment;

    try {
      const raw = await this.chatJson<unknown>(
        'worker_page_synthesis',
        this.config.model,
        NOTES_WORKER_SYSTEM_PROMPT,
        JSON.stringify(userPayload),
        0,
        true
      );
      const normalized = normalizeWorkerBlocksResponse(raw, input.page_number);
      if (normalized) return normalized;
      console.warn(
        `[worker] Non-conforming worker JSON on page ${input.page_number}; falling back to deterministic extraction.`
      );
      return this.fallback.runWorkerNoteCall(input);
    } catch (err) {
      if (this.config.strictCheckpoint && err instanceof RetryableLLMError) throw err;
      return this.fallback.runWorkerNoteCall(input);
    }
  }

  async runDiagramSpecialist(input: DiagramSpecialistInput): Promise<DiagramDetail | null> {
    try {
      const raw = await this.chatJson<DiagramDetail>(
        'diagram_specialist',
        this.config.fastModel,
        DIAGRAM_SPECIALIST_SYSTEM_PROMPT,
        JSON.stringify({ hint: input.hint, transcript_segment: input.transcript_segment }),
        0
      );
      if (raw && typeof raw.diagram_description === 'string') {
        const elements = Array.isArray(raw.elements) ? raw.elements : [];
        const flow = Array.isArray(raw.flow) ? raw.flow : [];
        const mermaid_code =
          sanitizeMermaidCode(raw.mermaid_code) ??
          buildFallbackMermaidCode({
            diagram_description: raw.diagram_description,
            elements,
            flow,
          });
        return {
          diagram_description: raw.diagram_description,
          elements,
          flow,
          caption: typeof raw.caption === 'string' ? raw.caption : undefined,
          mermaid_code,
        };
      }
      return this.fallback.runDiagramSpecialist(input);
    } catch (err) {
      if (this.config.strictCheckpoint && err instanceof RetryableLLMError) throw err;
      return this.fallback.runDiagramSpecialist(input);
    }
  }

  async resolveConflictsBatch(conflicts: FlaggedConflict[]): Promise<ConflictResolution[]> {
    if (conflicts.length === 0) return [];
    try {
      const res = await this.chatJson<{ resolutions?: ConflictResolution[] }>(
        'conflict_resolver_batch',
        this.config.fastModel,
        CONFLICT_RESOLVER_SYSTEM_PROMPT,
        JSON.stringify({ conflicts }),
        0
      );
      return Array.isArray(res.resolutions) ? res.resolutions : [];
    } catch (err) {
      if (this.config.strictCheckpoint && err instanceof RetryableLLMError) throw err;
      return this.fallback.resolveConflictsBatch(conflicts);
    }
  }

  getCostLogs(): StageCostLog[] {
    return this.tracker.getLogs();
  }

  getTotalCalls(): number {
    return this.tracker.getTotalCalls();
  }
}

export function createLLMProvider(
  maxLlmCalls: number,
  opts: { strictCheckpoint?: boolean } = {}
): LLMProvider {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (apiKey) {
    return new OpenRouterProvider({
      apiKey,
      baseUrl: process.env.OPENROUTER_BASE_URL?.trim() || 'https://openrouter.ai/api/v1',
      model: process.env.LLM_MODEL?.trim() || 'openrouter/free',
      fastModel: process.env.LLM_FAST_MODEL?.trim() || 'openrouter/free',
      embeddingModel: process.env.EMBEDDING_MODEL?.trim() || '',
      siteUrl: process.env.OPENROUTER_SITE_URL?.trim() || 'http://localhost:5173',
      appName: process.env.OPENROUTER_APP_NAME?.trim() || 'drew.ai',
      enablePromptCaching: process.env.OPENROUTER_ENABLE_PROMPT_CACHING === 'true',
      strictCheckpoint: opts.strictCheckpoint ?? false,
      maxLlmCalls,
    });
  }
  return new DeterministicLocalProvider(maxLlmCalls);
}
