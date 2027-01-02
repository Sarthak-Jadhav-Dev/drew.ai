import { RetryableLLMError, formatPreviousPageSummary, normalizeWorkerBlocksResponse, type LLMProvider } from './llmProvider.js';
import { type BoundaryEvaluationLog, type CorrectionRecord, type DriftReport, type LectureInput, type LecturePage, type NoteTakerConfig, type NoteTakerResult, type StageCostLog, type StrippedCitationLog, type TimestampConfidence } from './types.js';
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
export declare function runNoteTakerPipeline(rawInput: LectureInput | null, options?: RunNoteTakerOptions): Promise<NoteTakerResult>;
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
