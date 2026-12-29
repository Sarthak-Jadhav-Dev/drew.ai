import { type LLMProvider } from './llmProvider.js';
import { type DualMemoryStore } from './stages/stage3Retrieve.js';
import { type BoundaryEvaluationLog, type CorrectionRecord, type DriftReport, type LectureInput, type LecturePage, type NoteTakerConfig, type NoteTakerResult, type StageCostLog, type StrippedCitationLog, type TimestampConfidence } from './types.js';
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
export declare function runNoteTakerPipeline(rawInput: LectureInput | null, options?: RunNoteTakerOptions): Promise<NoteTakerResult>;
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
