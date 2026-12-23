import { compileRenderDocument } from './exportCompiler.js';
import { createLLMProvider, type LLMProvider } from './llmProvider.js';
import { runStage0Ingest } from './stages/stage0Ingest.js';
import { runStage1Segmentation } from './stages/stage1Segment.js';
import { runStage2CorrectionPreScan } from './stages/stage2CorrectionScan.js';
import { runStage3Retrieve, type DualMemoryStore } from './stages/stage3Retrieve.js';
import { runStage4Synthesize } from './stages/stage4Synthesize.js';
import { runStage5VerifyCitations } from './stages/stage5VerifyCitations.js';
import { runStage6Commit } from './stages/stage6Commit.js';
import { runStage7Checkpoint } from './stages/stage7Checkpoint.js';
import {
  DEFAULT_NOTE_TAKER_CONFIG,
  LectureInputSchema,
  type CorrectionRecord,
  type DriftReport,
  type LectureInput,
  type NoteTakerConfig,
  type NoteTakerResult,
  type StrippedCitationLog,
} from './types.js';

export interface RunNoteTakerOptions {
  config?: Partial<NoteTakerConfig>;
  provider?: LLMProvider;
}

/**
 * Module 1 Orchestrator: Incremental, Context-Aware Lecture Note-Taker (Stages 0–7).
 * Emits both full audit state AND the decoupled Module 2 Render Document.
 */
export async function runNoteTakerPipeline(
  rawInput: LectureInput,
  options: RunNoteTakerOptions = {}
): Promise<NoteTakerResult> {
  const input = LectureInputSchema.parse(rawInput);
  const config: NoteTakerConfig = {
    ...DEFAULT_NOTE_TAKER_CONFIG,
    ...options.config,
  };
  const provider = options.provider ?? createLLMProvider(config.maxLlmCalls);

  // Stage 0 — Ingest & sentence normalization
  const ingested = runStage0Ingest(input);

  // Stage 1 — Dynamic Segmentation ("Pages")
  const { pages, boundaryLogs } = await runStage1Segmentation(ingested, provider, config);

  const store: DualMemoryStore = {
    concepts: [],
    pageVectors: [],
    committedPages: [],
  };
  const corrections: CorrectionRecord[] = [];
  const strippedCitations: StrippedCitationLog[] = [];
  const driftReports: DriftReport[] = [];

  let conceptCounter = 0;
  const nextConceptId = () => {
    conceptCounter += 1;
    return `c_${String(conceptCounter).padStart(4, '0')}`;
  };

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];

    // Stage 2 — Correction Pre-Scan
    const correctionCandidates = runStage2CorrectionPreScan(page, config);

    // Stage 3 — Context Retrieval (dual-store + sliding window)
    const retrievalContext = await runStage3Retrieve(page, store, provider, config);

    // Stage 4 — Incremental Synthesis
    const draftNote = await runStage4Synthesize(
      page,
      correctionCandidates,
      retrievalContext,
      store,
      provider
    );

    // Stage 5 — Citation Grounding Verification
    const { verifiedNote, strippedCitations: pageStripped } =
      await runStage5VerifyCitations(draftNote, store, provider, config);
    strippedCitations.push(...pageStripped);

    // Stage 6 — Memory Update (Atomic Commit)
    await runStage6Commit(verifiedNote, store, corrections, provider, nextConceptId);

    // Stage 7 — Periodic Hierarchical Checkpoint (every N pages)
    if ((i + 1) % config.checkpointEveryPages === 0) {
      const spanStart = Math.max(0, i + 1 - config.checkpointEveryPages);
      const report = await runStage7Checkpoint(
        pages.slice(spanStart, i + 1),
        store.committedPages.slice(spanStart, i + 1),
        corrections,
        provider
      );
      driftReports.push(report);
    }
  }

  // Run final checkpoint if lecture had pages not covered by the periodic interval
  if (pages.length > 0 && pages.length % config.checkpointEveryPages !== 0) {
    const alreadyCovered =
      Math.floor(pages.length / config.checkpointEveryPages) * config.checkpointEveryPages;
    const report = await runStage7Checkpoint(
      pages.slice(alreadyCovered),
      store.committedPages.slice(alreadyCovered),
      corrections,
      provider
    );
    driftReports.push(report);
  }

  const course = ingested.course || 'General Lecture';
  const date = ingested.date || new Date().toISOString().slice(0, 10);

  // Export Compiler -> strict Module 2 Render Document contract
  const renderDocument = compileRenderDocument({
    title: ingested.title,
    course,
    date,
    duration_seconds: ingested.duration_seconds,
    timestamp_confidence: ingested.timestamp_confidence,
    page_notes: store.committedPages,
    concepts: store.concepts,
    corrections,
    drift_reports: driftReports,
  });

  const byStage = provider.getCostLogs();
  const totalCost = Number(
    byStage.reduce((sum, s) => sum + s.estimated_cost_usd, 0).toFixed(6)
  );

  return {
    video_id: ingested.video_id,
    title: ingested.title,
    course,
    date,
    duration_seconds: ingested.duration_seconds,
    timestamp_confidence: ingested.timestamp_confidence,
    timestamp_warnings: ingested.timestamp_warnings,
    provider_mode: provider.mode,
    pages,
    boundary_logs: boundaryLogs,
    page_notes: store.committedPages,
    concepts: store.concepts,
    corrections,
    stripped_citations: strippedCitations,
    drift_reports: driftReports,
    cost_summary: {
      total_llm_calls: provider.getTotalCalls(),
      max_llm_calls: config.maxLlmCalls,
      total_estimated_cost_usd: totalCost,
      by_stage: byStage,
    },
    render_document: renderDocument,
  };
}

export * from './types.js';
export { compileRenderDocument } from './exportCompiler.js';
export { runStage0Ingest } from './stages/stage0Ingest.js';
export { runStage1Segmentation } from './stages/stage1Segment.js';
export { runStage2CorrectionPreScan } from './stages/stage2CorrectionScan.js';
export { runStage3Retrieve } from './stages/stage3Retrieve.js';
export { runStage4Synthesize } from './stages/stage4Synthesize.js';
export { runStage5VerifyCitations } from './stages/stage5VerifyCitations.js';
export { runStage6Commit } from './stages/stage6Commit.js';
export { runStage7Checkpoint } from './stages/stage7Checkpoint.js';
