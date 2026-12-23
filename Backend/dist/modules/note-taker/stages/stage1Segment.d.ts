import type { LLMProvider } from '../llmProvider.js';
import type { BoundaryEvaluationLog, IngestedTranscript, LecturePage, NoteTakerConfig } from '../types.js';
export interface Stage1Output {
    pages: LecturePage[];
    boundaryLogs: BoundaryEvaluationLog[];
}
/**
 * Stage 1 — Dynamic Segmentation ("Pages").
 * TextTiling-style rolling lexical-cohesion windows + cheap boundary classifier.
 * Guarantees:
 * - Cuts only on sentence boundaries, never mid-sentence.
 * - Minimum page length of 90s (except final trailing remainder).
 * - Hard ceiling stop so no page exceeds ~10 min (configurable).
 */
export declare function runStage1Segmentation(ingested: IngestedTranscript, provider: LLMProvider, config: NoteTakerConfig): Promise<Stage1Output>;
