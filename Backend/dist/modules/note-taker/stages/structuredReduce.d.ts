import type { LLMProvider } from '../llmProvider.js';
import type { ConceptIndexEntry, CorrectionRecord, DriftReport, LecturePage, NoteTakerConfig, PageNote, StrippedCitationLog } from '../types.js';
import { type WorkerPageOutput } from '../workerTypes.js';
export interface StructuredReduceOutput {
    page_notes: PageNote[];
    concepts: ConceptIndexEntry[];
    corrections: CorrectionRecord[];
    stripped_citations: StrippedCitationLog[];
    drift_reports: DriftReport[];
    conflicts_flagged: number;
    conflicts_resolved_by_llm: number;
    drift_escalations: number;
}
/**
 * Structured Reduce — ONE programmatic pass (zero LLM for the merge itself).
 * 1. Merges worker concept blocks into the Concept Index by cue / key_term match.
 * 2. Dedupes bullets & supersedes (never deletes!) concepts on conflict/correction.
 * 3. Runs citation overlap pre-filter locally.
 * 4. Conditional Conflict Resolver: ONE batched LLM call covering ALL flagged conflicts.
 * 5. Drift Audit Lite (zero LLM): embedding-overlap check across whole doc.
 * 6. Conditional Drift Escalation: LLM checks ONLY spans below overlap threshold.
 */
export declare function runStructuredReduce(params: {
    pages: LecturePage[];
    workerOutputs: WorkerPageOutput[];
    provider: LLMProvider;
    config: NoteTakerConfig;
}): Promise<StructuredReduceOutput>;
