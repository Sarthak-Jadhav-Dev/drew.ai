import type { LLMProvider } from '../llmProvider.js';
import type { LecturePage, NoteTakerConfig } from '../types.js';
import type { PreparedPageContext, WorkerPageOutput } from '../workerTypes.js';
export interface ParallelMapOptions {
    pages: LecturePage[];
    contexts: PreparedPageContext[];
    provider: LLMProvider;
    config: NoteTakerConfig;
    /** Already-completed page outputs loaded from checkpoint (skipped on resume). */
    existingOutputs?: Map<number, WorkerPageOutput>;
    /** Called immediately as EACH worker lands (streaming per-page checkpoint). */
    onPageComplete?: (output: WorkerPageOutput, completedCount: number) => Promise<void>;
}
/**
 * Parallel Map — spawns one independent worker per page with bounded concurrency (default 6).
 * - Unfinished pages run concurrently; completed pages from checkpoints are skipped immediately.
 * - Diagram-flagged pages ONLY invoke the small diagram-specialist call alongside/after the worker.
 * - Each worker's JSON is streamed to `onPageComplete` the instant it lands.
 */
export declare function runParallelMapWorkers(options: ParallelMapOptions): Promise<WorkerPageOutput[]>;
