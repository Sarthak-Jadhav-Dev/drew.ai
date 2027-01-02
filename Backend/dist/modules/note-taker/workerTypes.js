import { z } from 'zod';
/**
 * Single bullet inside a worker concept block (either plain string or object with uncertain flag).
 */
export const WorkerNoteBulletSchema = z.union([
    z.string(),
    z.object({
        text: z.string(),
        uncertain: z.boolean().optional(),
    }),
]);
export const DiagramDetailSchema = z.object({
    diagram_description: z.string(),
    elements: z.array(z.string()).default([]),
    flow: z.array(z.string()).default([]),
    caption: z.string().optional(),
    mermaid_code: z.string().nullable().optional(),
});
/**
 * Strip markdown fences and validate basic Mermaid diagram header.
 */
export function sanitizeMermaidCode(raw) {
    if (!raw || typeof raw !== 'string')
        return null;
    const cleaned = raw
        .replace(/^```(?:mermaid)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .replace(/\\n/g, '\n')
        .trim();
    if (!cleaned)
        return null;
    const validHeader = /^(flowchart|graph|sequenceDiagram|stateDiagram|classDiagram|erDiagram|mindmap|timeline|pie)\b/i;
    return validHeader.test(cleaned) ? cleaned : null;
}
/**
 * Build a safe, deterministic Mermaid flowchart when the LLM omits mermaid_code
 * or when running in offline/deterministic mode.
 */
export function buildFallbackMermaidCode(detail) {
    const esc = (s) => s
        .replace(/["`<>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 42);
    const flow = (detail.flow ?? []).map(esc).filter(Boolean).slice(0, 6);
    if (flow.length >= 2) {
        const lines = ['flowchart LR'];
        for (let i = 0; i < flow.length; i++) {
            lines.push(`  N${i}["${flow[i]}"]`);
            if (i > 0)
                lines.push(`  N${i - 1} --> N${i}`);
        }
        return lines.join('\n');
    }
    const elements = (detail.elements ?? []).map(esc).filter(Boolean).slice(0, 6);
    if (elements.length >= 2) {
        const root = esc(detail.diagram_description) || 'Diagram';
        const lines = ['flowchart TD', `  ROOT["${root}"]`];
        for (let i = 0; i < elements.length; i++) {
            lines.push(`  E${i}["${elements[i]}"]`);
            lines.push(`  ROOT --> E${i}`);
        }
        return lines.join('\n');
    }
    return null;
}
/**
 * Block-type labels enforced during core generation (Step 1D).
 */
export const WorkerBlockTypeSchema = z.enum([
    'definition',
    'history',
    'behavior',
    'example',
    'procedure',
    'correction',
    'aside',
    'continuation',
]);
/**
 * Exact output shape for a concept block produced by a core generation worker.
 */
export const WorkerConceptBlockSchema = z.object({
    topic: z.string().min(1),
    cue: z.string().min(1),
    block_type: WorkerBlockTypeSchema.optional(),
    notes: z.array(WorkerNoteBulletSchema).default([]),
    diagram_present: z.boolean().default(false),
    diagram_description: z.string().nullable().default(null),
    key_terms: z.array(z.string()).default([]),
    diagram_detail: DiagramDetailSchema.nullable().optional(),
});
export function bulletToString(b) {
    if (typeof b === 'string')
        return b.trim();
    const suffix = b.uncertain ? ' [uncertain]' : '';
    return `${b.text.trim()}${suffix}`;
}
//# sourceMappingURL=workerTypes.js.map