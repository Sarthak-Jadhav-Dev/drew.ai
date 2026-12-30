import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { _clearInMemoryStoreForTests } from '../src/db.js';
import {
  DEFAULT_NOTE_TAKER_CONFIG,
  RetryableLLMError,
  formatPreviousPageSummary,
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
  title: 'Calculus Optimization & Resume Test',
  course: 'Calculus I',
  transcript: [
    { start: 0, duration: 40, text: 'The Chain Rule is defined as: dy/dx equals f prime of g of x times g prime of x.' },
    { start: 41, duration: 40, text: 'Remember this carefully, it will definitely be on the exam.' },
    { start: 82, duration: 40, text: 'Now let us move on to worked example one: differentiate (3x^2 + 1)^5 step by step.' },
    { start: 123, duration: 40, text: 'Step 1: Let u = 3x^2 + 1, so the derivative is 30x(3x^2 + 1)^4.' },
    { start: 164, duration: 40, text: 'Now let us move on to a completely different topic: eigenvalues and eigenvectors of square matrices.' },
    { start: 205, duration: 40, text: 'An eigenvector v satisfies A times v equals lambda times v, where lambda is the eigenvalue.' },
    { start: 246, duration: 40, text: 'Step 1: Compute det(A - lambda I) = 0 to find the characteristic polynomial.' },
  ],
};

describe('Phase 1: Token Usage Optimizations', () => {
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

  it('Stage 1 skips classifyBoundary LLM calls on obvious auto-split / transition cues', async () => {
    const ingested = runStage0Ingest(MULTI_PAGE_LECTURE);
    const provider = new DeterministicLocalProvider();
    const spy = vi.spyOn(provider, 'classifyBoundary');

    const seg = await runStage1Segmentation(ingested, provider, {
      ...DEFAULT_NOTE_TAKER_CONFIG,
      minPageSeconds: 60,
      targetCeilingSeconds: 150,
      hardCeilingSeconds: 200,
    });
    expect(seg.pages.length).toBeGreaterThanOrEqual(2);
    expect(spy).not.toHaveBeenCalled();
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
              { concept_id: 'c_0001', relation: 'elaborates', citation_ts: '01:40' }, // exact match -> local accept
              { concept_id: 'c_0002', relation: 'references', citation_ts: '01:45' }, // unrelated -> local reject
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
    expect(result.strippedCitations[0].reason).toContain('low_local_grounding');
  });
});

describe('Phase 2 & 3: Checkpointing, Resume & Prompt Caching', () => {
  it('pauses on RetryableLLMError and resumes without re-synthesizing committed pages', async () => {
    const baseProvider = new DeterministicLocalProvider();
    const synthCalls: number[] = [];
    let shouldFailPage2 = true;

    const flakyProvider = {
      ...baseProvider,
      mode: 'openrouter_free' as const,
      embed: baseProvider.embed.bind(baseProvider),
      classifyBoundary: baseProvider.classifyBoundary.bind(baseProvider),
      verifyCitation: baseProvider.verifyCitation.bind(baseProvider),
      auditCheckpoint: baseProvider.auditCheckpoint.bind(baseProvider),
      getCostLogs: baseProvider.getCostLogs.bind(baseProvider),
      getTotalCalls: baseProvider.getTotalCalls.bind(baseProvider),
      async synthesizePage(input: Parameters<typeof baseProvider.synthesizePage>[0]) {
        synthCalls.push(input.page.page_number);
        if (shouldFailPage2 && input.page.page_number === 2) {
          throw new RetryableLLMError('429 rate limited on page 2', 'stage4_synthesis', 429);
        }
        return baseProvider.synthesizePage(input);
      },
    };

    let savedCheckpoint: PipelineCheckpointState | null = null;
    await expect(
      runNoteTakerPipeline(MULTI_PAGE_LECTURE, {
        config: { minPageSeconds: 60, targetCeilingSeconds: 100, hardCeilingSeconds: 130 },
        provider: flakyProvider,
        strictCheckpoint: true,
        onCheckpoint: async (state) => {
          savedCheckpoint = state;
        },
      })
    ).rejects.toBeInstanceOf(RetryableLLMError);

    expect(savedCheckpoint).not.toBeNull();
    expect(savedCheckpoint!.last_committed_page).toBe(1);
    expect(savedCheckpoint!.pages.length).toBeGreaterThanOrEqual(2);
    expect(synthCalls).toEqual([1, 2]);

    // Resume after rate limit clears -> page 1 MUST NOT be re-synthesized
    shouldFailPage2 = false;
    synthCalls.length = 0;

    const finalResult = await runNoteTakerPipeline(null, {
      config: { minPageSeconds: 60, targetCeilingSeconds: 100, hardCeilingSeconds: 130 },
      provider: flakyProvider,
      strictCheckpoint: true,
      resumeFrom: savedCheckpoint!,
    });

    expect(synthCalls).not.toContain(1);
    expect(synthCalls).toContain(2);
    expect(finalResult.page_notes.length).toBe(savedCheckpoint!.pages.length);
  });

  it('OpenRouterProvider sends compact JSON and optional ephemeral cache_control', async () => {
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
      expect(userContent).not.toContain('\n  '); // compact JSON, no pretty-print
      expect(userContent).not.toContain('fallback_pages'); // omitted when unused
      expect(provider.getCostLogs()[0].cached_tokens).toBe(128);
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('normalizePageNoteResponse maps common LLM synonym keys and rejects empty payloads', () => {
    const page = {
      page_number: 2,
      start_ts: 60,
      end_ts: 120,
      raw_text: 'Sample text',
      sentence_units: [],
      boundary_confidence: 1,
      boundary_reason: 'end_of_lecture' as const,
    };
    const normalized = normalizePageNoteResponse(
      {
        headings: [
          {
            title: 'Chain Rule',
            category: 'definition',
            content: 'If y = f(g(x)), then dy/dx = f\'(g(x)) * g\'(x).',
          },
          {
            name: 'Worked Example',
            kind: 'example',
            body: 'Step 1: Let u = 3x^2 + 1.',
          },
        ],
      },
      page
    );
    expect(normalized).not.toBeNull();
    expect(normalized!.headings).toHaveLength(2);
    expect(normalized!.headings[0].heading).toBe('Chain Rule');
    expect(normalized!.headings[0].content_markdown).toContain('dy/dx');
    expect(normalized!.headings[1].type).toBe('elaboration');
    expect(normalized!.headings[1].section_kind).toBe('example');

    // Completely invalid payload safely returns null so provider falls back
    expect(normalizePageNoteResponse({ headings: [{ foo: 'bar' }] }, page)).toBeNull();
  });
});

describe('Resumable Pipeline Jobs REST API (/api/pipeline/jobs)', () => {
  let server: http.Server;
  let baseUrl: string;
  let savedOpenRouterKey: string | undefined;

  beforeAll(async () => {
    // Keep automated tests deterministic & offline (don't spend live OpenRouter API quota)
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

    // Alice lists her job
    const aliceList = await apiJson('/api/pipeline/jobs', {
      headers: { Authorization: `Bearer ${alice.body.token}` },
    });
    expect(aliceList.body.jobs).toHaveLength(1);

    // Bob cannot view Alice's job
    const bobRead = await apiJson(`/api/pipeline/jobs/${jobId}`, {
      headers: { Authorization: `Bearer ${bob.body.token}` },
    });
    expect(bobRead.status).toBe(404);

    // Alice deletes her job
    const del = await apiJson(`/api/pipeline/jobs/${jobId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${alice.body.token}` },
    });
    expect(del.status).toBe(200);
  });
});
