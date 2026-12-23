import type { IngestedTranscript, LectureInput } from '../types.js';
/**
 * Stage 0 — Ingest.
 * Normalizes raw caption chunks into sentence-level units with reliable start/end timestamps.
 * Degrades gracefully when timestamps are missing or noisy by interpolating synthetically
 * and flagging `timestamp_confidence: 'low'`.
 */
export declare function runStage0Ingest(input: LectureInput): IngestedTranscript;
