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
});
/**
 * Exact output shape defined by Prompts/Notes-Prompt.txt.
 */
export const WorkerConceptBlockSchema = z.object({
    topic: z.string().min(1),
    cue: z.string().min(1),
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