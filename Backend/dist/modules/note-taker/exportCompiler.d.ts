import type { ConceptIndexEntry, CorrectionRecord, DriftReport, PageNote, RenderDocument, TimestampConfidence } from './types.js';
/**
 * Module 1 Export Compiler.
 * Converts Module 1 internal schemas into the strict Module 2 Render Document contract.
 * Module 2 consumes ONLY this output and never reads Module 1 internal state.
 */
export declare function compileRenderDocument(input: {
    title: string;
    course?: string;
    date?: string;
    duration_seconds: number;
    timestamp_confidence: TimestampConfidence;
    page_notes: PageNote[];
    concepts: ConceptIndexEntry[];
    corrections: CorrectionRecord[];
    drift_reports: DriftReport[];
}): RenderDocument;
