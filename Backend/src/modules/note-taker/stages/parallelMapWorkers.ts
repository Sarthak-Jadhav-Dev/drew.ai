import { track } from '../../../utils/stageTimer.js';
import type { LLMProvider } from '../llmProvider.js';
import type { LecturePage, NoteTakerConfig } from '../types.js';
import { normalizeTranscriptForPrompt } from '../utils.js';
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
export async function runParallelMapWorkers(
  options: ParallelMapOptions
): Promise<WorkerPageOutput[]> {
  const { pages, contexts, provider, config } = options;
  const concurrency = Math.max(1, Math.min(8, config.workerConcurrency || 6));

  const resultsByPage = new Map<number, WorkerPageOutput>(options.existingOutputs ?? []);
  const pendingIndices: number[] = [];

  for (let i = 0; i < pages.length; i++) {
    if (!resultsByPage.has(pages[i].page_number)) {
      pendingIndices.push(i);
    }
  }

  let cursor = 0;
  let firstError: unknown = null;

  const runWorker = async (): Promise<void> => {
    while (cursor < pendingIndices.length && firstError === null) {
      const idx = pendingIndices[cursor];
      cursor += 1;
      const page = pages[idx];
      const ctx = contexts[idx];

      try {
        const transcriptSegment = normalizeTranscriptForPrompt(page.raw_text);

        // Rule A zero-token guard: skip LLM entirely if the page is pure greeting/intro/filler
        const blocks = !transcriptSegment
          ? []
          : await track(
              'worker_page_synthesis',
              () =>
                provider.runWorkerNoteCall({
                  page_number: page.page_number,
                  transcript_segment: transcriptSegment,
                  bridge_context: ctx.bridge_context,
                  concept_index_hits: ctx.concept_index_hits,
                  correction_hints: ctx.correction_hints,
                }),
              { pageIndex: idx }
            );

        // Conditional Diagram Specialist: ONLY runs on diagram-flagged pages!
        let diagramEnriched = false;
        const flaggedBlocks = blocks.filter((b) => b.diagram_present);
        const shouldRunDiagram = flaggedBlocks.length > 0 || (ctx.diagram_cue_flag && blocks.length > 0);

        if (shouldRunDiagram && provider.runDiagramSpecialist) {
          const targets = flaggedBlocks.length > 0 ? flaggedBlocks : [blocks[0]];
          for (const target of targets.slice(0, 2)) {
            const detail = await track(
              'diagram_specialist',
              () =>
                provider.runDiagramSpecialist!({
                  transcript_segment: transcriptSegment.slice(0, 2500),
                  hint: target.diagram_description || target.topic,
                }),
              { pageIndex: idx }
            );
            if (detail) {
              target.diagram_present = true;
              target.diagram_description = detail.diagram_description;
              target.diagram_detail = detail;
              diagramEnriched = true;
            }
          }
        }

        const output: WorkerPageOutput = {
          page_number: page.page_number,
          blocks,
          diagram_enriched: diagramEnriched,
        };
        resultsByPage.set(page.page_number, output);

        if (options.onPageComplete) {
          await options.onPageComplete(output, resultsByPage.size);
        }
      } catch (err) {
        if (firstError === null) {
          firstError = err;
        }
        return;
      }
    }
  };

  const poolSize = Math.min(concurrency, Math.max(1, pendingIndices.length));
  await Promise.all(Array.from({ length: poolSize }, () => runWorker()));

  if (firstError !== null) {
    throw firstError;
  }

  return pages.map((p) => {
    const out = resultsByPage.get(p.page_number);
    if (!out) {
      throw new Error(`Missing worker output for page ${p.page_number}.`);
    }
    return out;
  });
}
