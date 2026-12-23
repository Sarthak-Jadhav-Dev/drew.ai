import type { CorrectionCandidate, LecturePage, NoteTakerConfig } from '../types.js';
/**
 * Stage 2 — Correction Pre-Scan.
 * Recall-oriented cue-phrase detector extracting self-repair structure:
 * reparandum_span -> interregnum (cue phrase) -> repair_span.
 */
export declare function runStage2CorrectionPreScan(page: LecturePage, config: NoteTakerConfig): CorrectionCandidate[];
