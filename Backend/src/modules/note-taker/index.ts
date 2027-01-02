import { compileRenderDocument } from './exportCompiler.js';
import {
  DeterministicLocalProvider,
  RetryableLLMError,
  createLLMProvider,
  formatPreviousPageSummary,
  normalizeWorkerBlocksResponse,
  type LLMProvider,
} from './llmProvider.js';
import { track } from '../../utils/stageTimer.js';
import { runBatchContextPrep } from './stages/batchContextPrep.js';
import { runOptionalEnrichmentPass } from './stages/optionalEnrichment.js';
import { runParallelMapWorkers } from './stages/parallelMapWorkers.js';
import { runStage0Ingest } from './stages/stage0Ingest.js';
import { runStage1Segmentation } from './stages/stage1Segment.js';
import { runStructuredReduce } from './stages/structuredReduce.js';
import {
  DEFAULT_NOTE_TAKER_CONFIG,
  LectureInputSchema,
  type BoundaryEvaluationLog,
  type CorrectionRecord,
  type DriftReport,
  type LectureInput,
  type LecturePage,
  type NoteTakerConfig,
  type NoteTakerResult,
  type StageCostLog,
  type StrippedCitationLog,
  type TimestampConfidence,
} from './types.js';
import type { WorkerPageOutput } from './workerTypes.js';
import type { DualMemoryStore } from './stages/stage3Retrieve.js';

export interface PipelineCheckpointState {
  video_id: string;
  title: string;
  course: string;
  date: string;
  duration_seconds: number;
  timestamp_confidence: TimestampConfidence;
  timestamp_warnings: string[];
  pages: LecturePage[];
  boundary_logs: BoundaryEvaluationLog[];
  last_committed_page: number;
  store: DualMemoryStore;
  corrections: CorrectionRecord[];
  stripped_citations: StrippedCitationLog[];
  drift_reports: DriftReport[];
  cost_summary: StageCostLog[];
  concept_counter: number;
  worker_outputs?: WorkerPageOutput[];
}

export interface RunNoteTakerOptions {
  config?: Partial<NoteTakerConfig>;
  provider?: LLMProvider;
  strictCheckpoint?: boolean;
  resumeFrom?: PipelineCheckpointState;
  onCheckpoint?: (state: PipelineCheckpointState) => Promise<void>;
}

/**
 * Token-Optimized Module 1 Orchestrator:
 *   1. Stage 0 Ingest + Stage 1 Segmentation (100% zero-LLM)
 *   2. Checkpoint: pages committed
 *   3. Batch Context Prep (zero-LLM, all pages at once)
 *   4. Parallel Map Workers (bounded concurrency, Notes-Prompt.txt verbatim)
 *      + Conditional Diagram Specialist (flagged pages only)
 *      + Streaming per-page checkpoint as each worker lands
 *   5. Structured Reduce — one programmatic pass (zero-LLM merge, dedupe, supersede)
 *      + Conditional Batched Conflict Resolver (one call for all conflicts)
 *   6. Drift Audit — Lite (zero-LLM embedding overlap)
 *      + Conditional Drift Escalation (low-overlap spans only)
 *   7. Export Compiler -> strict RenderDocument JSON (zero-LLM)
 */
export async function runNoteTakerPipeline(
  rawInput: LectureInput | null,
  options: RunNoteTakerOptions = {}
): Promise<NoteTakerResult> {
  const resume = options.resumeFrom;
  const userOverrides = options.config ?? {};
  const baseConfig: NoteTakerConfig = {
    ...DEFAULT_NOTE_TAKER_CONFIG,
    ...userOverrides,
  };
  const provider =
    options.provider ??
    createLLMProvider(baseConfig.maxLlmCalls, {
      strictCheckpoint: Boolean(options.strictCheckpoint),
    });

  // Zero-LLM local provider used exclusively for Stage 1 segmentation/cohesion
  const localSegProvider = new DeterministicLocalProvider(baseConfig.maxLlmCalls);

  let videoId: string;
  let title: string;
  let course: string;
  let date: string;
  let durationSeconds: number;
  let timestampConfidence: TimestampConfidence;
  let timestampWarnings: string[];
  let pages: LecturePage[];
  let boundaryLogs: BoundaryEvaluationLog[];
  let config: NoteTakerConfig = baseConfig;

  if (resume) {
    videoId = resume.video_id;
    title = resume.title;
    course = resume.course;
    date = resume.date;
    durationSeconds = resume.duration_seconds;
    timestampConfidence = resume.timestamp_confidence;
    timestampWarnings = resume.timestamp_warnings;
    pages = resume.pages;
    boundaryLogs = resume.boundary_logs;
  } else {
    if (!rawInput) {
      throw new Error('Either rawInput or resumeFrom checkpoint state is required.');
    }
    const input = LectureInputSchema.parse(rawInput);

    // 1. Ingest (zero LLM)
    const ingested = await track('stage0_ingest', () => runStage0Ingest(input));

    // Adaptive page sizing for long lectures (> 60 min) unless explicitly overridden
    if (
      ingested.duration_seconds > 3600 &&
      userOverrides.targetCeilingSeconds === undefined &&
      userOverrides.hardCeilingSeconds === undefined
    ) {
      config = {
        ...baseConfig,
        targetCeilingSeconds: 600,
        hardCeilingSeconds: 720,
      };
    }

    // 2. Segmentation into pages (zero LLM)
    const seg = await track('stage1_segmentation', () =>
      runStage1Segmentation(ingested, localSegProvider, config)
    );
    videoId = ingested.video_id;
    title = ingested.title;
    course = ingested.course || 'General Lecture';
    date = ingested.date || new Date().toISOString().slice(0, 10);
    durationSeconds = ingested.duration_seconds;
    timestampConfidence = ingested.timestamp_confidence;
    timestampWarnings = ingested.timestamp_warnings;
    pages = seg.pages;
    boundaryLogs = seg.boundaryLogs;
  }

  // Restore any already-completed parallel worker outputs from checkpoint
  const existingOutputs = new Map<number, WorkerPageOutput>();
  if (resume?.worker_outputs && resume.worker_outputs.length > 0) {
    for (const wo of resume.worker_outputs) {
      existingOutputs.set(wo.page_number, wo);
    }
  }

  const buildSnapshot = (
    completedCount: number,
    reduced?: {
      concepts: NoteTakerResult['concepts'];
      pageNotes: NoteTakerResult['page_notes'];
      corrections: CorrectionRecord[];
      strippedCitations: StrippedCitationLog[];
      driftReports: DriftReport[];
    }
  ): PipelineCheckpointState => ({
    video_id: videoId,
    title,
    course,
    date,
    duration_seconds: durationSeconds,
    timestamp_confidence: timestampConfidence,
    timestamp_warnings: timestampWarnings,
    pages,
    boundary_logs: boundaryLogs,
    last_committed_page: completedCount,
    store: {
      concepts: reduced ? structuredClone(reduced.concepts) : [],
      pageVectors: [],
      committedPages: reduced ? structuredClone(reduced.pageNotes) : [],
    },
    corrections: reduced ? structuredClone(reduced.corrections) : [],
    stripped_citations: reduced ? structuredClone(reduced.strippedCitations) : [],
    drift_reports: reduced ? structuredClone(reduced.driftReports) : [],
    cost_summary: provider.getCostLogs(),
    concept_counter: reduced ? reduced.concepts.length : 0,
    worker_outputs: [...existingOutputs.values()].sort((a, b) => a.page_number - b.page_number),
  });

  // Save initial post-Stage-1 checkpoint (pages committed, storage only)
  if (!resume && options.onCheckpoint) {
    await options.onCheckpoint(buildSnapshot(0));
  }

  // 3. Batch Context Prep (zero LLM — all pages at once before any worker spawns)
  const preparedContexts = await track('batch_context_prep', () =>
    runBatchContextPrep(pages, config)
  );

  // 4. Parallel Map Workers (+ conditional diagram specialist + streaming checkpoints)
  const workerOutputs = await runParallelMapWorkers({
    pages,
    contexts: preparedContexts,
    provider,
    config,
    existingOutputs,
    onPageComplete: async (output, completedCount) => {
      existingOutputs.set(output.page_number, output);
      if (options.onCheckpoint) {
        await options.onCheckpoint(buildSnapshot(completedCount));
      }
    },
  });

  // 5. Structured Reduce (zero-LLM merge) + conditional Conflict Resolver + Drift Audit Lite/Escalation
  const reduced = await track('structured_reduce', () =>
    runStructuredReduce({
      pages,
      workerOutputs,
      provider,
      config,
    })
  );

  // 5.5 Optional Additive Enrichment Layer (toggleable via config.enableEnrichment)
  const enrichment = await runOptionalEnrichmentPass({
    pageNotes: reduced.page_notes,
    provider,
    config,
  });

  // 6. Export Compiler -> strict Module 2 RenderDocument JSON (zero LLM)
  const renderDocument = await track('merge_export_compiler', () =>
    compileRenderDocument({
      title,
      course,
      date,
      duration_seconds: durationSeconds,
      timestamp_confidence: timestampConfidence,
      page_notes: enrichment.page_notes,
      concepts: reduced.concepts,
      corrections: reduced.corrections,
      drift_reports: reduced.drift_reports,
    })
  );

  const byStage = provider.getCostLogs();
  const totalCost = Number(
    byStage.reduce((sum, s) => sum + s.estimated_cost_usd, 0).toFixed(6)
  );

  return {
    video_id: videoId,
    title,
    course,
    date,
    duration_seconds: durationSeconds,
    timestamp_confidence: timestampConfidence,
    timestamp_warnings: timestampWarnings,
    provider_mode: provider.mode,
    pages,
    boundary_logs: boundaryLogs,
    page_notes: reduced.page_notes,
    concepts: reduced.concepts,
    corrections: reduced.corrections,
    stripped_citations: reduced.stripped_citations,
    drift_reports: reduced.drift_reports,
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
export * from './workerTypes.js';
export { RetryableLLMError, formatPreviousPageSummary, normalizeWorkerBlocksResponse };
export { compileRenderDocument } from './exportCompiler.js';
export { runBatchContextPrep } from './stages/batchContextPrep.js';
export { runOptionalEnrichmentPass } from './stages/optionalEnrichment.js';
export { runParallelMapWorkers } from './stages/parallelMapWorkers.js';
export { runStructuredReduce } from './stages/structuredReduce.js';
export { runStage0Ingest } from './stages/stage0Ingest.js';
export { runStage1Segmentation } from './stages/stage1Segment.js';
export { runStage2CorrectionPreScan } from './stages/stage2CorrectionScan.js';
export { runStage3Retrieve } from './stages/stage3Retrieve.js';
export { runStage4Synthesize } from './stages/stage4Synthesize.js';
export { runStage5VerifyCitations } from './stages/stage5VerifyCitations.js';
export { runStage6Commit } from './stages/stage6Commit.js';
export { runStage7Checkpoint } from './stages/stage7Checkpoint.js';
