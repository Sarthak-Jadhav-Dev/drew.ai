import type { LLMProvider } from '../llmProvider.js';
import type { CorrectionRecord, PageNote } from '../types.js';
import type { DualMemoryStore } from './stage3Retrieve.js';
export interface CommitResult {
    newConceptIds: string[];
    newCorrections: CorrectionRecord[];
}
/**
 * Stage 6 — Memory Update (Atomic Commit).
 * Snapshots in-memory state before writing so any failure rolls back completely — never partial writes.
 * Old superseded concept entries are marked `status: 'superseded'` with `superseded_by` (never deleted).
 */
export declare function runStage6Commit(note: PageNote, store: DualMemoryStore, correctionsLog: CorrectionRecord[], provider: LLMProvider, nextConceptId: () => string): Promise<CommitResult>;
