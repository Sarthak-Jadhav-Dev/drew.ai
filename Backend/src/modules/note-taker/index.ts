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
}

export interface RunNoteTakerOptions {
  config?: Partial<NoteTakerConfig>;
  provider?: LLMProvider;
  strictCheckpoint?: boolean;
  resumeFrom?: PipelineCheckpointState;
  onCheckpoint?: (state: PipelineCheckpointState) => Promise<void>;
}

/**
 * Module 1 Orchestrator: Incremental, Context-Aware Lecture Note-Taker (Stages 0–7).
 * Supports per-page checkpointing and resuming from a saved `PipelineCheckpointState`.
 * Emits both full audit state AND the decoupled Module 2 Render Document.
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
    // Resuming from Stage 1+ checkpoint: never re-ingest or re-segment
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

    // Stage 0 — Ingest & sentence normalization
    const ingested = runStage0Ingest(input);

    // Adaptive page sizing for long lectures (> 60 min) unless explicitly overridden
    if (
      ingested.duration_seconds > 3600 &&
      userOverrides.targetCeilingSeconds === undefined &&
      userOverrides.hardCeilingSeconds === undefined
    ) {
      config = {
        ...baseConfig,
        targetCeilingSeconds: 600, // 10 min
        hardCeilingSeconds: 720, // 12 min
      };
    }

    // Stage 1 — Dynamic Segmentation ("Pages")
    const seg = await runStage1Segmentation(ingested, provider, config);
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

  const store: DualMemoryStore = resume
    ? {
        concepts: structuredClone(resume.store.concepts),
        pageVectors: structuredClone(resume.store.pageVectors),
        committedPages: structuredClone(resume.store.committedPages),
      }
    : {
        concepts: [],
        pageVectors: [],
        committedPages: [],
      };
  const corrections: CorrectionRecord[] = resume ? structuredClone(resume.corrections) : [];
  const strippedCitations: StrippedCitationLog[] = resume
    ? structuredClone(resume.stripped_citations)
    : [];
  const driftReports: DriftReport[] = resume ? structuredClone(resume.drift_reports) : [];

  let conceptCounter = resume ? resume.concept_counter : 0;
  const nextConceptId = () => {
    conceptCounter += 1;
    return `c_${String(conceptCounter).padStart(4, '0')}`;
  };

  const buildSnapshot = (lastCommittedPage: number): PipelineCheckpointState => ({
    video_id: videoId,
    title,
    course,
    date,
    duration_seconds: durationSeconds,
    timestamp_confidence: timestampConfidence,
    timestamp_warnings: timestampWarnings,
    pages,
    boundary_logs: boundaryLogs,
    last_committed_page: lastCommittedPage,
    store: {
      concepts: structuredClone(store.concepts),
      pageVectors: structuredClone(store.pageVectors),
      committedPages: structuredClone(store.committedPages),
    },
    corrections: structuredClone(corrections),
    stripped_citations: structuredClone(strippedCitations),
    drift_reports: structuredClone(driftReports),
    cost_summary: provider.getCostLogs(),
    concept_counter: conceptCounter,
  });

  const startIndex = resume ? resume.last_committed_page : 0;

  // Save initial post-Stage-1 checkpoint on fresh runs
  if (!resume && options.onCheckpoint) {
    await options.onCheckpoint(buildSnapshot(0));
  }

  for (let i = startIndex; i < pages.length; i++) {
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

    // Persist atomic per-page checkpoint so mid-run failures can resume from i + 1
    if (options.onCheckpoint) {
      await options.onCheckpoint(buildSnapshot(i + 1));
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

  // Export Compiler -> strict Module 2 Render Document contract
  const renderDocument = compileRenderDocument({
    title,
    course,
    date,
    duration_seconds: durationSeconds,
    timestamp_confidence: timestampConfidence,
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
export { RetryableLLMError, formatPreviousPageSummary } from './llmProvider.js';
export { compileRenderDocument } from './exportCompiler.js';
export { runStage0Ingest } from './stages/stage0Ingest.js';
export { runStage1Segmentation } from './stages/stage1Segment.js';
export { runStage2CorrectionPreScan } from './stages/stage2CorrectionScan.js';
export { runStage3Retrieve } from './stages/stage3Retrieve.js';
export { runStage4Synthesize } from './stages/stage4Synthesize.js';
export { runStage5VerifyCitations } from './stages/stage5VerifyCitations.js';
export { runStage6Commit } from './stages/stage6Commit.js';
export { runStage7Checkpoint } from './stages/stage7Checkpoint.js';
