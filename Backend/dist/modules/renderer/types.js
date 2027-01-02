import { z } from 'zod';
/**
 * Module 2 Input Contract: the Render Document.
 * Strictly validated with NO silent coercion (rejects malformed payloads with exact field paths).
 */
export const RenderSectionTypeSchema = z.enum([
    'definition',
    'history',
    'behavior',
    'example',
    'procedure',
    'aside',
    'correction',
    'continuation',
]);
export const RenderSectionSchema = z.object({
    heading: z.string().trim().min(1, 'heading is required'),
    type: RenderSectionTypeSchema,
    content_markdown: z.string().trim().min(1, 'content_markdown is required'),
    citation: z.string().nullable().optional(),
    callout: z.string().nullable().optional(),
});
export const RenderGlossaryItemSchema = z.object({
    term: z.string().trim().min(1, 'term is required'),
    definition: z.string().trim().min(1, 'definition is required'),
    first_seen: z.string().trim().min(1, 'first_seen is required'),
});
export const RenderRevisionNoteSchema = z.object({
    note: z.string().trim().min(1, 'note is required'),
    visible: z.boolean(),
});
export const RenderDocumentSchema = z.object({
    title: z.string().trim().min(1, 'title is required'),
    metadata: z.object({
        duration_min: z.number().finite().positive('duration_min must be a positive number'),
        page_count: z.number().int().positive('page_count must be a positive integer'),
        date: z.string().trim().min(1, 'date is required'),
        course: z.string().trim().min(1, 'course is required'),
        timestamp_confidence: z.enum(['high', 'low']).optional(),
    }),
    sections: z.array(RenderSectionSchema).min(1, 'sections must contain at least one section'),
    glossary: z.array(RenderGlossaryItemSchema).optional().default([]),
    revision_notes: z.array(RenderRevisionNoteSchema).optional().default([]),
});
/**
 * Fixed v1 Template Library IDs.
 */
export const TemplateIdSchema = z.enum(['cornell', 'outline', 'concept-map-sidebar']);
export class RenderValidationError extends Error {
    issues;
    constructor(message, issues) {
        super(message);
        this.issues = issues;
        this.name = 'RenderValidationError';
    }
}
export class LayoutQAError extends Error {
    report;
    constructor(message, report) {
        super(message);
        this.report = report;
        this.name = 'LayoutQAError';
    }
}
//# sourceMappingURL=types.js.map