import { type RenderDocument, type StageASelectionResult, type TemplateId, type TemplateMetadata } from '../types.js';
export declare const TEMPLATE_LIBRARY: TemplateMetadata[];
/**
 * Strictly validate a Render Document (rejects invalid input, never silently coerces).
 */
export declare function validateRenderDocument(raw: unknown): RenderDocument;
/**
 * Stage A — Template Selection.
 * 100% deterministic rule-based heuristic (zero LLM calls).
 * Always exposes the heuristic choice and allows explicit user override.
 */
export declare function runStageASelectTemplate(rawDocument: unknown, userTemplateOverride?: TemplateId): StageASelectionResult;
