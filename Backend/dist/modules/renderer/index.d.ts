import { TEMPLATE_LIBRARY, runStageASelectTemplate, validateRenderDocument } from './stages/stageASelectTemplate.js';
import { runStageBMapFields } from './stages/stageBMapFields.js';
import { renderHtmlFromContext } from './stages/stageCRender.js';
import { computeRenderDocHash, listExportsForLecture } from './stages/stageESave.js';
import { type ExportRecord, type StageASelectionResult, type TemplateContext, type TemplateId } from './types.js';
export interface RenderPdfOptions {
    templateId?: TemplateId;
    exportsDir?: string;
    skipCache?: boolean;
}
export interface PreviewResult {
    selection: StageASelectionResult;
    context: TemplateContext;
    html: string;
}
/**
 * Preview HTML rendering (Stages A -> B -> HTML) without launching Chromium PDF export.
 */
export declare function previewRenderedLecture(rawDocument: unknown, templateOverride?: TemplateId): PreviewResult;
export interface RenderedPdfBufferResult {
    selection: StageASelectionResult;
    lectureSlug: string;
    sourceHash: string;
    pdfBuffer: Buffer;
    qaReport: import('./types.js').LayoutQAReport;
}
/**
 * Stages A -> B -> C -> D returning the validated PDF Buffer in memory
 * (reused by Database and Supabase BYOS storage backends).
 */
export declare function renderLectureToPdfBuffer(rawDocument: unknown, options?: {
    templateId?: TemplateId;
}): Promise<RenderedPdfBufferResult>;
/**
 * Full Module 2 Pipeline (Stages A -> B -> C -> D -> E).
 * Consumes ONLY the Render Document contract. Zero LLM calls.
 */
export declare function renderLectureToPdf(rawDocument: unknown, options?: RenderPdfOptions): Promise<ExportRecord>;
export * from './types.js';
export { TEMPLATE_LIBRARY, validateRenderDocument, runStageASelectTemplate, runStageBMapFields, renderHtmlFromContext, listExportsForLecture, computeRenderDocHash, };
