import type { ExportRecord, LayoutQAReport, RenderDocument, TemplateId } from '../types.js';
export declare function computeRenderDocHash(document: RenderDocument, templateId: TemplateId): string;
export declare function findCachedExport(exportsDir: string, lectureSlug: string, sourceHash: string, templateId: TemplateId): ExportRecord | null;
export declare function getNextVersion(exportsDir: string, lectureSlug: string): number;
/**
 * Stage E — Save / Versioned Export.
 * Atomic write-to-temp-then-rename guarantees zero partial/corrupt PDFs on failure
 * and never silently overwrites a prior version.
 */
export declare function runStageESaveVersionedExport(params: {
    exportsDir: string;
    title: string;
    templateId: TemplateId;
    heuristicTemplateId: TemplateId;
    sourceHash: string;
    pdfBuffer: Buffer;
    qaReport: LayoutQAReport;
}): ExportRecord;
export declare function listExportsForLecture(exportsDir: string, title?: string): ExportRecord[];
