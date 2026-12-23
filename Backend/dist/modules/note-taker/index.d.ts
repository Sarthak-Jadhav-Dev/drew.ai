import { type LLMProvider } from './llmProvider.js';
import { type LectureInput, type NoteTakerConfig, type NoteTakerResult } from './types.js';
export interface RunNoteTakerOptions {
    config?: Partial<NoteTakerConfig>;
    provider?: LLMProvider;
}
/**
 * Module 1 Orchestrator: Incremental, Context-Aware Lecture Note-Taker (Stages 0–7).
 * Emits both full audit state AND the decoupled Module 2 Render Document.
 */
export declare function runNoteTakerPipeline(rawInput: LectureInput, options?: RunNoteTakerOptions): Promise<NoteTakerResult>;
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
