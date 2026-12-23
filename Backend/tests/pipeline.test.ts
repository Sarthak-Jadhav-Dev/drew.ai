import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  runNoteTakerPipeline,
  runStage0Ingest,
  runStage2CorrectionPreScan,
  runStage5VerifyCitations,
  DEFAULT_NOTE_TAKER_CONFIG,
  type LectureInput,
} from '../src/modules/note-taker/index.js';
import { DeterministicLocalProvider } from '../src/modules/note-taker/llmProvider.js';
import {
  RenderValidationError,
  computeRenderDocHash,
  previewRenderedLecture,
  renderLectureToPdf,
  runStageASelectTemplate,
  runStageBMapFields,
} from '../src/modules/renderer/index.js';

const SAMPLE_LECTURE: LectureInput = {
  video_id: 'calc4chRule',
  title: 'Lecture 4: The Chain Rule',
  course: 'Calculus I',
  date: '2026-03-04',
  transcript: [
    { start: 0, duration: 28, text: 'Today we introduce the Chain Rule for differentiating composite functions.' },
    { start: 29, duration: 34, text: 'The Chain Rule is defined as: if y equals f(g(x)), then dy/dx = f\'(g(x)) * g\'(x).' },
    { start: 64, duration: 26, text: 'Remember this carefully, this formula will be on the exam.' },
    { start: 91, duration: 30, text: 'Now let us move on to a worked example. Consider differentiating h(x) = (3x^2 + 1)^5 step by step.' },
    { start: 122, duration: 28, text: 'Step 1: Let u = 3x^2 + 1 so f(u) = u^5.' },
    { start: 151, duration: 28, text: 'Step 2: Multiply derivatives to get 5(3x^2 + 1)^4 * 6x = 30x(3x^2 + 1)^4.' },
    { start: 180, duration: 32, text: 'Wait no, let me rephrase the Chain Rule requirement: f must be differentiable at g(x) and g must be differentiable at x.' },
    { start: 213, duration: 28, text: 'For example, evaluate d/dx of sin(x^3) = cos(x^3) * 3x^2.' },
  ],
};

describe('Module 1: Incremental, Context-Aware Lecture Note-Taker', () => {
  it('Stage 0 flags low timestamp confidence when timestamps are missing', () => {
    const ingested = runStage0Ingest({
      video_id: 'missingTs01',
      title: 'No Timestamps',
      transcript: [
        { text: 'First sentence without timestamp.' },
        { text: 'Second sentence without timestamp.' },
      ],
    });
    expect(ingested.timestamp_confidence).toBe('low');
    expect(ingested.timestamp_warnings.length).toBeGreaterThan(0);
    expect(ingested.sentences.every((s) => s.end_ts >= s.start_ts)).toBe(true);
  });

  it('Stage 2 extracts reparandum -> cue -> repair correction candidates', () => {
    const ingested = runStage0Ingest(SAMPLE_LECTURE);
    const fakePage = {
      page_number: 1,
      start_ts: 0,
      end_ts: 240,
      raw_text: ingested.sentences.map((s) => s.text).join(' '),
      sentence_units: ingested.sentences,
      boundary_confidence: 1,
      boundary_reason: 'end_of_lecture' as const,
    };
    const candidates = runStage2CorrectionPreScan(fakePage, DEFAULT_NOTE_TAKER_CONFIG);
    expect(candidates.length).toBeGreaterThanOrEqual(1);
    expect(candidates[0].type).toBe('correction_candidate');
    expect(candidates[0].repair_span.toLowerCase()).toContain('differentiable');
  });

  it('Stage 5 strips unverified or nonexistent concept citations while preserving note content', async () => {
    const provider = new DeterministicLocalProvider();
    const { verifiedNote, strippedCitations } = await runStage5VerifyCitations(
      {
        page_number: 2,
        timestamp_range: [100, 200],
        headings: [
          {
            heading: 'Fabricated Citation Test',
            type: 'elaboration',
            content_markdown: 'Important lecture detail that must remain preserved.',
            links: [
              {
                concept_id: 'c_9999',
                relation: 'elaborates',
                citation_ts: '02:00',
              },
            ],
            supersedes: null,
          },
        ],
      },
      { concepts: [], pageVectors: [], committedPages: [] },
      provider,
      DEFAULT_NOTE_TAKER_CONFIG
    );
    expect(verifiedNote.headings[0].content_markdown).toContain('Important lecture detail');
    expect(verifiedNote.headings[0].links).toHaveLength(0);
    expect(strippedCitations).toHaveLength(1);
    expect(strippedCitations[0].target).toBe('c_9999');
  });

  it('Runs Stages 0–7 end-to-end and emits a valid Module 2 Render Document', async () => {
    const result = await runNoteTakerPipeline(SAMPLE_LECTURE, {
      config: { minPageSeconds: 60, checkpointEveryPages: 2 },
    });
    expect(result.pages.length).toBeGreaterThanOrEqual(1);
    expect(result.page_notes.length).toBe(result.pages.length);
    expect(result.concepts.length).toBeGreaterThanOrEqual(1);
    expect(result.drift_reports.length).toBeGreaterThanOrEqual(1);
    expect(result.corrections.length).toBeGreaterThanOrEqual(1);
    // Export Compiler emits revision notes hidden by default
    expect(result.render_document.revision_notes.every((rn) => rn.visible === false)).toBe(true);
    // Strict schema check in Module 2
    const stageA = runStageASelectTemplate(result.render_document);
    expect(['cornell', 'outline', 'concept-map-sidebar']).toContain(stageA.template_id);
  });
});

describe('Module 2: Lecture Notes Rendering & PDF Export Module', () => {
  it('Rejects invalid Render Documents without silent coercion and names failing field', () => {
    expect(() =>
      runStageASelectTemplate({
        title: 'Bad Doc',
        metadata: { duration_min: 10, page_count: 1, date: '2026-03-04', course: 'CS101' },
        sections: [{ heading: 'Oops', type: 'invalid_type', content_markdown: 'Body' }],
      })
    ).toThrowError(RenderValidationError);

    try {
      runStageASelectTemplate({
        title: 'Bad Doc',
        metadata: { duration_min: 10, page_count: 1, date: '2026-03-04', course: 'CS101' },
        sections: [{ heading: 'Oops', type: 'invalid_type', content_markdown: 'Body' }],
      });
    } catch (err) {
      expect(err).toBeInstanceOf(RenderValidationError);
      expect((err as RenderValidationError).issues[0].field).toBe('sections.0.type');
    }
  });

  it('Stage B is deterministic, excludes visible:false revision notes, and sanitizes raw HTML', () => {
    const doc = {
      title: 'Determinism Test',
      metadata: { duration_min: 30, page_count: 3, date: '2026-03-04', course: 'Math' },
      sections: [
        {
          heading: 'Chain Rule',
          type: 'definition' as const,
          content_markdown: 'Formula: `dy/dx` <script>alert(1)</script> **bold**',
          citation: '04:12',
          callout: 'exam-relevant',
        },
      ],
      glossary: [
        { term: 'Zebra', definition: 'Last term', first_seen: 'Page 2' },
        { term: 'Chain Rule', definition: 'Composite derivative', first_seen: 'Page 1' },
      ],
      revision_notes: [
        { note: 'SECRET_HIDDEN_REVISION', visible: false },
        { note: 'PUBLIC_REVISION', visible: true },
      ],
    };

    const validated = runStageASelectTemplate(doc).document;
    const ctx1 = runStageBMapFields(validated, 'cornell');
    const ctx2 = runStageBMapFields(validated, 'cornell');
    expect(ctx1).toEqual(ctx2);
    expect(ctx1.glossary_sorted.map((g) => g.term)).toEqual(['Chain Rule', 'Zebra']);
    expect(ctx1.rendered_sections[0].html).not.toContain('<script>');
    expect(ctx1.rendered_sections[0].citation_anchor).toBe('gloss-chain-rule');
    expect(ctx1.visible_revision_notes).toEqual(['PUBLIC_REVISION']);

    const { html } = previewRenderedLecture(doc, 'concept-map-sidebar');
    expect(html).not.toContain('SECRET_HIDDEN_REVISION');
    expect(html).toContain('PUBLIC_REVISION');
  });

  it('Stages A–E render valid PDF via headless Chromium, pass QA, cache hits, and version properly', async () => {
    const tmpExports = fs.mkdtempSync(path.join(os.tmpdir(), 'drew-pdf-test-'));
    try {
      const noteResult = await runNoteTakerPipeline(SAMPLE_LECTURE, {
        config: { minPageSeconds: 60 },
      });
      const renderDoc = noteResult.render_document;

      // First render -> v1 created
      const v1 = await renderLectureToPdf(renderDoc, {
        templateId: 'cornell',
        exportsDir: tmpExports,
      });
      expect(v1.version).toBe(1);
      expect(v1.cached).toBe(false);
      expect(v1.qa_report.passed).toBe(true);
      expect(fs.existsSync(v1.file_path)).toBe(true);
      expect(v1.size_bytes).toBeGreaterThan(1000);
      expect(v1.source_render_doc_hash).toBe(computeRenderDocHash(renderDoc, 'cornell'));

      // Identical second render -> cached hit!
      const cached = await renderLectureToPdf(renderDoc, {
        templateId: 'cornell',
        exportsDir: tmpExports,
      });
      expect(cached.cached).toBe(true);
      expect(cached.file).toBe(v1.file);

      // Different template -> v2 created without overwriting v1!
      const v2 = await renderLectureToPdf(renderDoc, {
        templateId: 'concept-map-sidebar',
        exportsDir: tmpExports,
      });
      expect(v2.version).toBe(2);
      expect(v2.qa_report.passed).toBe(true);
      expect(fs.existsSync(v1.file_path)).toBe(true);
      expect(fs.existsSync(v2.file_path)).toBe(true);

      // Third template -> v3 outline
      const v3 = await renderLectureToPdf(renderDoc, {
        templateId: 'outline',
        exportsDir: tmpExports,
      });
      expect(v3.version).toBe(3);
      expect(v3.qa_report.passed).toBe(true);

      // Verify zero temp files leaked
      const leftovers = fs.readdirSync(tmpExports).filter((f) => f.startsWith('.tmp-'));
      expect(leftovers).toEqual([]);
    } finally {
      fs.rmSync(tmpExports, { recursive: true, force: true });
    }
  }, 60000);
});
