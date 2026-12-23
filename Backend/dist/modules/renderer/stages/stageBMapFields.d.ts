import type { RenderDocument, TemplateContext, TemplateId } from '../types.js';
/**
 * Stage B — Field Mapping.
 * Pure, deterministic, unit-testable transformation: (RenderDocument, template_id) -> TemplateContext.
 * Zero AI calls. Never leaks revision_notes where visible === false.
 */
export declare function runStageBMapFields(document: RenderDocument, templateId: TemplateId): TemplateContext;
