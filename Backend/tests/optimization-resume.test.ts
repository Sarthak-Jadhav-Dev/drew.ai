import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { _clearInMemoryStoreForTests } from '../src/db.js';
import {
  DEFAULT_NOTE_TAKER_CONFIG,
  RetryableLLMError,
  formatPreviousPageSummary,
  normalizeWorkerBlocksResponse,
  runBatchContextPrep,
  runNoteTakerPipeline,
  runStage0Ingest,
  runStage1Segmentation,
  runStage5VerifyCitations,
  type LectureInput,
  type PipelineCheckpointState,
} from '../src/modules/note-taker/index.js';
import {
  DeterministicLocalProvider,
  OpenRouterProvider,
  normalizePageNoteResponse,
} from '../src/modules/note-taker/llmProvider.js';
import { normalizeTranscriptForPrompt } from '../src/modules/note-taker/utils.js';
import { app } from '../src/server.js';

const MULTI_PAGE_LECTURE: LectureInput = {
  video_id: 'optResume01',
  title: 'Bipolar Encoding & Serial Transmission',
  course: 'Computer Networks',
  transcript: [
    { start: 0, duration: 40, text: 'Bipolar encoding uses three levels: above line, below line, and on line. AMI treats 0 as baseline and inverts 1 between high and low.' },
    { start: 41, duration: 40, text: 'Pseudoternary is the inverse of AMI: 1 is baseline and 0 inverts. Adv: less DC component, better sync. Dis: baseline wander.' },
    { start: 82, duration: 40, text: 'Now let us move on to serial transmission. As shown in this bitstream diagram, bits are sent sequentially one at a time over one channel.' },
    { start: 123, duration: 40, text: 'Asynchronous sends bytes framed with start and stop bits. Synchronous sends continuous frames. Isochronous sends at fixed time intervals.' },
    { start: 164, duration: 40, text: 'Now let us move on to a correction: actually, AMI does not eliminate baseline wander on long runs of zeros; scrambling is needed.' },
    { start: 205, duration: 40, text: 'Remember this carefully, this comparison will definitely be on the exam.' },
  ],
};

describe('Optimized Parallel Map-Reduce Pipeline', () => {
  it('normalizeTranscriptForPrompt strips fillers and collapses consecutive duplicates', () => {
    const cleaned = normalizeTranscriptForPrompt('um uh the the Chain Rule is, you know, kind of so so important.');
    expect(cleaned).not.toMatch(/\b(um|uh|you know|kind of)\b/i);
    expect(cleaned).toContain('the Chain Rule');
    expect(cleaned).not.toContain('the the');
    expect(cleaned).not.toContain('so so');
  });

  it('formatPreviousPageSummary emits compact markdown without pretty-printed JSON', () => {
    const summary = formatPreviousPageSummary({
      page_number: 2,
      timestamp_range: [100, 200],
      headings: [
        {
          heading: 'Chain Rule Definition',
          type: 'new_topic',
          content_markdown: 'Derivative of f(g(x)) is f\'(g(x)) * g\'(x).',
          links: [{ concept_id: 'c_0001', relation: 'elaborates', citation_ts: '01:40' }],
          supersedes: null,
        },
      ],
    });
    expect(summary).toContain('Page 2 headings:');
    expect(summary).toContain('c_0001');
    expect(summary).not.toContain('"timestamp_range"');
  });

  it('normalizeWorkerBlocksResponse parses top-level arrays, uncertain bullets, and wrapped objects', () => {
    const blocks = normalizeWorkerBlocksResponse(
      [
        {
          topic: 'Bipolar encoding',
          cue: 'Bipolar — 3 levels?',
          notes: [
            'AMI → 0 = baseline, 1 = invert',
            { text: 'May cause baseline wander on long zero runs', uncertain: true },
          ],
          diagram_present: false,
          diagram_description: null,
          key_terms: ['bipolar encoding', 'AMI'],
        },
      ],
      1
    );
    expect(blocks).not.toBeNull();
    expect(blocks).toHaveLength(1);
    expect(blocks![0].topic).toBe('Bipolar encoding');
    expect(blocks![0].notes).toHaveLength(2);

    // Wrapped object fallback
    const wrapped = normalizeWorkerBlocksResponse(
      { blocks: [{ topic: 'Serial', cue: 'Serial — how?', notes: ['1 bit at a time'] }] },
      2
    );
    expect(wrapped).toHaveLength(1);
    expect(wrapped![0].topic).toBe('Serial');
  });

  it('batchContextPrep computes bridge_context, concept_index_hits, and diagram_cue_flag with zero LLM', async () => {
    const ingested = runStage0Ingest(MULTI_PAGE_LECTURE);
    const localProvider = new DeterministicLocalProvider();
    const seg = await runStage1Segmentation(ingested, localProvider, {
      ...DEFAULT_NOTE_TAKER_CONFIG,
      minPageSeconds: 60,
      targetCeilingSeconds: 100,
      hardCeilingSeconds: 120,
    });
    const contexts = runBatchContextPrep(seg.pages, DEFAULT_NOTE_TAKER_CONFIG);
    expect(contexts).toHaveLength(seg.pages.length);
    expect(contexts[0].bridge_context).toContain('first segment');
    if (contexts.length > 1) {
      expect(contexts[1].bridge_context).toContain('Prev page 1');
    }
    expect(contexts.some((c) => c.diagram_cue_flag)).toBe(true);
  });

  it('runs diagram_specialist ONLY on diagram-flagged pages and pauses/resumes streaming worker checkpoints', async () => {
    const baseProvider = new DeterministicLocalProvider();
    const workerPages: number[] = [];
    const diagramCalls: number[] = [];
    let shouldFailPage2 = true;

    const flakyProvider = {
      ...baseProvider,
      mode: 'openrouter_free' as const,
      embed: baseProvider.embed.bind(baseProvider),
      classifyBoundary: baseProvider.classifyBoundary.bind(baseProvider),
      synthesizePage: baseProvider.synthesizePage.bind(baseProvider),
      verifyCitation: baseProvider.verifyCitation.bind(baseProvider),
      auditCheckpoint: baseProvider.auditCheckpoint.bind(baseProvider),
      resolveConflictsBatch: baseProvider.resolveConflictsBatch.bind(baseProvider),
      getCostLogs: baseProvider.getCostLogs.bind(baseProvider),
      getTotalCalls: baseProvider.getTotalCalls.bind(baseProvider),
      async runWorkerNoteCall(input: Parameters<typeof baseProvider.runWorkerNoteCall>[0]) {
        workerPages.push(input.page_number);
        if (shouldFailPage2 && input.page_number === 2) {
          throw new RetryableLLMError('429 rate limited on worker page 2', 'worker_page_synthesis', 429);
        }
        return baseProvider.runWorkerNoteCall(input);
      },
      async runDiagramSpecialist(input: Parameters<typeof baseProvider.runDiagramSpecialist>[0]) {
        diagramCalls.push(1);
        return baseProvider.runDiagramSpecialist(input);
      },
    };

    let savedCheckpoint: PipelineCheckpointState | null = null;
    await expect(
      runNoteTakerPipeline(MULTI_PAGE_LECTURE, {
        config: {
          minPageSeconds: 60,
          targetCeilingSeconds: 100,
          hardCeilingSeconds: 120,
          workerConcurrency: 1, // deterministic order for pause assertion
        },
        provider: flakyProvider,
        strictCheckpoint: true,
        onCheckpoint: async (state) => {
          savedCheckpoint = state;
        },
      })
    ).rejects.toBeInstanceOf(RetryableLLMError);

    expect(savedCheckpoint).not.toBeNull();
    expect(savedCheckpoint!.worker_outputs?.some((w) => w.page_number === 1)).toBe(true);
    expect(savedCheckpoint!.worker_outputs?.some((w) => w.page_number === 2)).toBe(false);

    // Resume: Page 1 MUST NOT be re-processed!
    shouldFailPage2 = false;
    workerPages.length = 0;

    const finalResult = await runNoteTakerPipeline(null, {
      config: {
        minPageSeconds: 60,
        targetCeilingSeconds: 100,
        hardCeilingSeconds: 120,
        workerConcurrency: 4,
      },
      provider: flakyProvider,
      strictCheckpoint: true,
      resumeFrom: savedCheckpoint!,
    });

    expect(workerPages).not.toContain(1);
    expect(workerPages).toContain(2);
    expect(finalResult.page_notes.length).toBe(savedCheckpoint!.pages.length);
    expect(finalResult.concepts.length).toBeGreaterThanOrEqual(1);
    expect(diagramCalls.length).toBeGreaterThanOrEqual(1);
  });

  it('Stage 5 resolves high-overlap and very-low-overlap citations locally without calling verifier LLM', async () => {
    const provider = new DeterministicLocalProvider();
    const spy = vi.spyOn(provider, 'verifyCitation');

    const result = await runStage5VerifyCitations(
      {
        page_number: 2,
        timestamp_range: [100, 200],
        headings: [
          {
            heading: 'Chain Rule Definition',
            type: 'elaboration',
            content_markdown: 'Chain Rule derivative of composite functions dy/dx = f\'(g(x)) * g\'(x).',
            links: [
              { concept_id: 'c_0001', relation: 'elaborates', citation_ts: '01:40' },
              { concept_id: 'c_0002', relation: 'references', citation_ts: '01:45' },
            ],
            supersedes: null,
          },
        ],
      },
      {
        concepts: [
          {
            concept_id: 'c_0001',
            title: 'Chain Rule Definition',
            description: 'Chain Rule derivative of composite functions dy/dx = f\'(g(x)) * g\'(x).',
            keywords: ['chain', 'rule', 'derivative', 'composite'],
            tags: ['calculus'],
            embedding: [],
            first_page: 1,
            importance: 0.9,
            status: 'active',
            superseded_by: null,
            linked_concepts: [],
            evolution_log: [],
          },
          {
            concept_id: 'c_0002',
            title: 'Photosynthesis Chloroplasts',
            description: 'Plants convert sunlight into chemical energy using chlorophyll inside leaves.',
            keywords: ['biology', 'plants', 'sunlight'],
            tags: ['biology'],
            embedding: [],
            first_page: 1,
            importance: 0.5,
            status: 'active',
            superseded_by: null,
            linked_concepts: [],
            evolution_log: [],
          },
        ],
        pageVectors: [],
        committedPages: [],
      },
      provider,
      DEFAULT_NOTE_TAKER_CONFIG
    );

    expect(spy).not.toHaveBeenCalled();
    expect(result.verifiedNote.headings[0].links).toHaveLength(1);
    expect(result.verifiedNote.headings[0].links[0].concept_id).toBe('c_0001');
    expect(result.strippedCitations).toHaveLength(1);
    expect(result.strippedCitations[0].target).toBe('c_0002');
  });

  it('OpenRouterProvider sends compact JSON, optional ephemeral cache_control, and normalizes synonyms', async () => {
    const capturedBodies: string[] = [];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      capturedBodies.push(String(init?.body ?? ''));
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  page_number: 1,
                  timestamp_range: [0, 10],
                  headings: [
                    {
                      heading: 'Cached Test',
                      type: 'new_topic',
                      content_markdown: 'Body text',
                      links: [],
                      supersedes: null,
                    },
                  ],
                }),
              },
            },
          ],
          usage: { prompt_tokens_details: { cached_tokens: 128 } },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    try {
      const provider = new OpenRouterProvider({
        apiKey: 'sk-test',
        baseUrl: 'https://openrouter.ai/api/v1',
        model: 'google/gemini-2.5-flash',
        fastModel: 'google/gemini-2.5-flash',
        embeddingModel: '',
        siteUrl: 'http://localhost:5173',
        appName: 'drew.ai',
        maxLlmCalls: 10,
        enablePromptCaching: true,
        strictCheckpoint: true,
        maxRetries: 1,
        retryBaseMs: 1,
      });

      await provider.synthesizePage({
        page: {
          page_number: 1,
          start_ts: 0,
          end_ts: 10,
          raw_text: 'um the the Chain Rule derivative',
          sentence_units: [],
          boundary_confidence: 1,
          boundary_reason: 'end_of_lecture',
        },
        correctionCandidates: [],
        retrievalContext: {
          previous_page_note: null,
          concept_hits: [],
          used_page_vector_fallback: false,
          page_hits: [],
          top_concept_similarity: 0,
        },
        allActiveConcepts: [],
      });

      const sent = JSON.parse(capturedBodies[0]);
      expect(sent.messages[0].content[0].cache_control).toEqual({ type: 'ephemeral' });
      const userContent = String(sent.messages[1].content);
      expect(userContent).not.toContain('\n  ');
      expect(userContent).not.toContain('fallback_pages');
      expect(provider.getCostLogs()[0].cached_tokens).toBe(128);
    } finally {
      fetchMock.mockRestore();
    }

    const page = {
      page_number: 2,
      start_ts: 60,
      end_ts: 120,
      raw_text: 'Sample text',
      sentence_units: [],
      boundary_confidence: 1,
      boundary_reason: 'end_of_lecture' as const,
    };
    expect(
      normalizePageNoteResponse(
        { headings: [{ title: 'Chain Rule', category: 'definition', content: 'dy/dx' }] },
        page
      )
    ).not.toBeNull();
  });
});

describe('Resumable Pipeline Jobs REST API (/api/pipeline/jobs)', () => {
  let server: http.Server;
  let baseUrl: string;
  let savedOpenRouterKey: string | undefined;

  beforeAll(async () => {
    savedOpenRouterKey = process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    if (savedOpenRouterKey !== undefined) {
      process.env.OPENROUTER_API_KEY = savedOpenRouterKey;
    }
    server.closeAllConnections?.();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    _clearInMemoryStoreForTests();
  });

  async function apiJson(path: string, init?: RequestInit) {
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
    return { status: res.status, body: await res.json() };
  }

  it('creates, lists, isolates, and deletes checkpointed pipeline jobs', async () => {
    const alice = await apiJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name: 'Alice', email: 'alice-jobs@uni.edu', password: 'password123' }),
    });
    const bob = await apiJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name: 'Bob', email: 'bob-jobs@uni.edu', password: 'password123' }),
    });

    const created = await apiJson('/api/pipeline/jobs', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.body.token}` },
      body: JSON.stringify({ useSample: true }),
    });
    expect(created.status).toBe(201);
    expect(created.body.job.status).toBe('completed');
    expect(created.body.job.last_committed_page).toBe(created.body.job.total_pages);
    expect(created.body.lecture.id).toBe(created.body.job.lecture_id);

    const jobId = created.body.job.job_id;

    const aliceList = await apiJson('/api/pipeline/jobs', {
      headers: { Authorization: `Bearer ${alice.body.token}` },
    });
    expect(aliceList.body.jobs).toHaveLength(1);

    const bobRead = await apiJson(`/api/pipeline/jobs/${jobId}`, {
      headers: { Authorization: `Bearer ${bob.body.token}` },
    });
    expect(bobRead.status).toBe(404);

    const del = await apiJson(`/api/pipeline/jobs/${jobId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${alice.body.token}` },
    });
    expect(del.status).toBe(200);
  });
});
