import type { LayoutQAReport, TemplateContext } from '../types.js';
/**
 * Compile self-contained server-side HTML (zero runtime JS required).
 * Also powers fast browser preview in the Frontend without re-running Module 1.
 */
export declare function renderHtmlFromContext(context: TemplateContext): string;
export declare function findChromeExecutable(): string;
/**
 * Pure structural QA validation usable without launching Chromium (e.g. fast unit tests).
 */
export declare function runStructuralLayoutQA(html: string, context: TemplateContext): LayoutQAReport;
export interface StageCRenderAndQAResult {
    html: string;
    pdfBuffer: Buffer;
    qaReport: LayoutQAReport;
}
/**
 * Stage C (HTML/CSS -> PDF) + Stage D (Deterministic Layout QA in headless Chromium).
 */
export declare function runStageCRenderWithQA(context: TemplateContext): Promise<StageCRenderAndQAResult>;
