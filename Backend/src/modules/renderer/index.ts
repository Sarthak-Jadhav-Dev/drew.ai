import path from 'node:path';
import { slugify } from '../note-taker/utils.js';
import {
  TEMPLATE_LIBRARY,
  runStageASelectTemplate,
  validateRenderDocument,
} from './stages/stageASelectTemplate.js';
import { runStageBMapFields } from './stages/stageBMapFields.js';
import { renderHtmlFromContext, runStageCRenderWithQA } from './stages/stageCRender.js';
import {
  computeRenderDocHash,
  findCachedExport,
  listExportsForLecture,
  runStageESaveVersionedExport,
} from './stages/stageESave.js';
import {
  LayoutQAError,
  type ExportRecord,
  type StageASelectionResult,
  type TemplateContext,
  type TemplateId,
} from './types.js';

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
export function previewRenderedLecture(
  rawDocument: unknown,
  templateOverride?: TemplateId
): PreviewResult {
  const selection = runStageASelectTemplate(rawDocument, templateOverride);
  const context = runStageBMapFields(selection.document, selection.template_id);
  const html = renderHtmlFromContext(context);
  return { selection, context, html };
}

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
export async function renderLectureToPdfBuffer(
  rawDocument: unknown,
  options: { templateId?: TemplateId } = {}
): Promise<RenderedPdfBufferResult> {
  const selection = runStageASelectTemplate(rawDocument, options.templateId);
  const lectureSlug = slugify(selection.document.title);
  const sourceHash = computeRenderDocHash(selection.document, selection.template_id);

  // Stage B — Pure Field Mapping -> TemplateContext
  const context = runStageBMapFields(selection.document, selection.template_id);

  // Stage C & D — Render PDF + Deterministic Layout QA in headless Chromium
  const { pdfBuffer, qaReport } = await runStageCRenderWithQA(context);
  if (!qaReport.passed) {
    throw new LayoutQAError(
      `PDF layout QA failed with ${qaReport.issues.length} issue(s): ${qaReport.issues.map((i) => i.message).join(' | ')}`,
      qaReport
    );
  }

  return { selection, lectureSlug, sourceHash, pdfBuffer, qaReport };
}

/**
 * Full Module 2 Pipeline (Stages A -> B -> C -> D -> E).
 * Consumes ONLY the Render Document contract. Zero LLM calls.
 */
export async function renderLectureToPdf(
  rawDocument: unknown,
  options: RenderPdfOptions = {}
): Promise<ExportRecord> {
  const exportsDir = path.resolve(options.exportsDir ?? process.env.EXPORTS_DIR ?? './exports');

  // Stage A — Validate & Select Template (deterministic heuristic, user-overridable)
  const selection = runStageASelectTemplate(rawDocument, options.templateId);
  const lectureSlug = slugify(selection.document.title);
  const sourceHash = computeRenderDocHash(selection.document, selection.template_id);

  // Caching: skip re-rendering when (RenderDocument, template_id) is unchanged
  if (!options.skipCache) {
    const cached = findCachedExport(exportsDir, lectureSlug, sourceHash, selection.template_id);
    if (cached) {
      return cached;
    }
  }

  const { pdfBuffer, qaReport } = await renderLectureToPdfBuffer(rawDocument, {
    templateId: selection.template_id,
  });

  // Stage E — Atomic Versioned Export
  return runStageESaveVersionedExport({
    exportsDir,
    title: selection.document.title,
    templateId: selection.template_id,
    heuristicTemplateId: selection.heuristic_template_id,
    sourceHash,
    pdfBuffer,
    qaReport,
  });
}

export * from './types.js';
export {
  TEMPLATE_LIBRARY,
  validateRenderDocument,
  runStageASelectTemplate,
  runStageBMapFields,
  renderHtmlFromContext,
  listExportsForLecture,
  computeRenderDocHash,
};
