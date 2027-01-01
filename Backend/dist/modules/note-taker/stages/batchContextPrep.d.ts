import type { LecturePage, NoteTakerConfig } from '../types.js';
import type { PreparedPageContext } from '../workerTypes.js';
/**
 * Batch Context Prep (zero LLM).
 * Precomputes context for EVERY page at once before any parallel worker spawns — no sequential waiting:
 * - bridge_context: concise preview of the previous page
 * - concept_index_hits: top-k keywords/cues from earlier pages
 * - diagram_cue_flag: regex hint for conditional diagram-specialist call
 * - correction_hints: Stage 2 self-repair candidates
 */
export declare function runBatchContextPrep(pages: LecturePage[], config: NoteTakerConfig): PreparedPageContext[];
