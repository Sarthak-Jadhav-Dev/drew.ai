import type { LLMProvider } from '../llmProvider.js';
import type { CorrectionRecord, DriftReport, LecturePage, PageNote } from '../types.js';
/**
 * Stage 7 — Periodic Hierarchical Checkpoint.
 * Re-grounds accumulated notes directly against the raw transcript span every N pages
 * to catch silent incremental drift. Any finding emits an audit-trailed correction
 * (never a silent edit) and always logs a DriftReport (even when clean).
 */
export declare function runStage7Checkpoint(pagesSpan: LecturePage[], notesSpan: PageNote[], correctionsLog: CorrectionRecord[], provider: LLMProvider): Promise<DriftReport>;
