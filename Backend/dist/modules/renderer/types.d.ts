import { z } from 'zod';
/**
 * Module 2 Input Contract: the Render Document.
 * Strictly validated with NO silent coercion (rejects malformed payloads with exact field paths).
 */
export declare const RenderSectionTypeSchema: z.ZodEnum<["definition", "history", "behavior", "example", "procedure", "aside", "correction", "continuation"]>;
export type RenderSectionType = z.infer<typeof RenderSectionTypeSchema>;
export declare const RenderSectionSchema: z.ZodObject<{
    heading: z.ZodString;
    type: z.ZodEnum<["definition", "history", "behavior", "example", "procedure", "aside", "correction", "continuation"]>;
    content_markdown: z.ZodString;
    citation: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    callout: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    type: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside";
    heading: string;
    content_markdown: string;
    callout?: string | null | undefined;
    citation?: string | null | undefined;
}, {
    type: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside";
    heading: string;
    content_markdown: string;
    callout?: string | null | undefined;
    citation?: string | null | undefined;
}>;
export declare const RenderGlossaryItemSchema: z.ZodObject<{
    term: z.ZodString;
    definition: z.ZodString;
    first_seen: z.ZodString;
}, "strip", z.ZodTypeAny, {
    definition: string;
    term: string;
    first_seen: string;
}, {
    definition: string;
    term: string;
    first_seen: string;
}>;
export declare const RenderRevisionNoteSchema: z.ZodObject<{
    note: z.ZodString;
    visible: z.ZodBoolean;
}, "strip", z.ZodTypeAny, {
    note: string;
    visible: boolean;
}, {
    note: string;
    visible: boolean;
}>;
export declare const RenderDocumentSchema: z.ZodObject<{
    title: z.ZodString;
    metadata: z.ZodObject<{
        duration_min: z.ZodNumber;
        page_count: z.ZodNumber;
        date: z.ZodString;
        course: z.ZodString;
        timestamp_confidence: z.ZodOptional<z.ZodEnum<["high", "low"]>>;
    }, "strip", z.ZodTypeAny, {
        course: string;
        date: string;
        duration_min: number;
        page_count: number;
        timestamp_confidence?: "high" | "low" | undefined;
    }, {
        course: string;
        date: string;
        duration_min: number;
        page_count: number;
        timestamp_confidence?: "high" | "low" | undefined;
    }>;
    sections: z.ZodArray<z.ZodObject<{
        heading: z.ZodString;
        type: z.ZodEnum<["definition", "history", "behavior", "example", "procedure", "aside", "correction", "continuation"]>;
        content_markdown: z.ZodString;
        citation: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        callout: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    }, "strip", z.ZodTypeAny, {
        type: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside";
        heading: string;
        content_markdown: string;
        callout?: string | null | undefined;
        citation?: string | null | undefined;
    }, {
        type: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside";
        heading: string;
        content_markdown: string;
        callout?: string | null | undefined;
        citation?: string | null | undefined;
    }>, "many">;
    glossary: z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodObject<{
        term: z.ZodString;
        definition: z.ZodString;
        first_seen: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        definition: string;
        term: string;
        first_seen: string;
    }, {
        definition: string;
        term: string;
        first_seen: string;
    }>, "many">>>;
    revision_notes: z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodObject<{
        note: z.ZodString;
        visible: z.ZodBoolean;
    }, "strip", z.ZodTypeAny, {
        note: string;
        visible: boolean;
    }, {
        note: string;
        visible: boolean;
    }>, "many">>>;
}, "strip", z.ZodTypeAny, {
    title: string;
    metadata: {
        course: string;
        date: string;
        duration_min: number;
        page_count: number;
        timestamp_confidence?: "high" | "low" | undefined;
    };
    sections: {
        type: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside";
        heading: string;
        content_markdown: string;
        callout?: string | null | undefined;
        citation?: string | null | undefined;
    }[];
    glossary: {
        definition: string;
        term: string;
        first_seen: string;
    }[];
    revision_notes: {
        note: string;
        visible: boolean;
    }[];
}, {
    title: string;
    metadata: {
        course: string;
        date: string;
        duration_min: number;
        page_count: number;
        timestamp_confidence?: "high" | "low" | undefined;
    };
    sections: {
        type: "continuation" | "correction" | "definition" | "history" | "behavior" | "example" | "procedure" | "aside";
        heading: string;
        content_markdown: string;
        callout?: string | null | undefined;
        citation?: string | null | undefined;
    }[];
    glossary?: {
        definition: string;
        term: string;
        first_seen: string;
    }[] | undefined;
    revision_notes?: {
        note: string;
        visible: boolean;
    }[] | undefined;
}>;
export type RenderDocument = z.infer<typeof RenderDocumentSchema>;
/**
 * Fixed v1 Template Library IDs.
 */
export declare const TemplateIdSchema: z.ZodEnum<["cornell", "outline", "concept-map-sidebar"]>;
export type TemplateId = z.infer<typeof TemplateIdSchema>;
export interface TemplateMetadata {
    id: TemplateId;
    name: string;
    description: string;
    best_for: string;
    page_size: 'A4' | 'Letter';
}
export interface StageASelectionResult {
    template_id: TemplateId;
    heuristic_template_id: TemplateId;
    heuristic_reason: string;
    overridden_by_user: boolean;
    type_counts: Record<RenderSectionType, number>;
    document: RenderDocument;
}
/**
 * Module 2 Internal: TemplateContext (Stage B output / Stage C input).
 */
export interface TocEntry {
    heading: string;
    anchor: string;
    type: RenderSectionType;
    citation: string | null;
    page_estimate: number;
}
export interface RenderedSection {
    anchor: string;
    index: number;
    heading: string;
    type: RenderSectionType;
    type_label: string;
    html: string;
    citation: string | null;
    citation_anchor: string | null;
    callout: string | null;
    has_callout: boolean;
    is_definition: boolean;
    is_example: boolean;
    is_aside: boolean;
    is_correction: boolean;
    is_continuation: boolean;
}
export interface SortedGlossaryEntry {
    term: string;
    anchor: string;
    definition_html: string;
    first_seen: string;
}
export interface CornellNoteEntry {
    anchor: string;
    circled_num: string;
    heading: string;
    cue: string;
    type: RenderSectionType;
    type_label: string;
    citation: string | null;
    citation_anchor: string | null;
    callout: string | null;
    has_callout: boolean;
    bullets: Array<{
        text_html: string;
        is_uncertain: boolean;
    }>;
    adv_dis_lines: Array<{
        kind: 'adv' | 'dis';
        text_html: string;
    }>;
    has_adv_dis: boolean;
    diagram_descriptions: string[];
    mermaid_diagrams: Array<{
        code: string;
        caption?: string;
    }>;
    has_mermaid: boolean;
    has_diagram: boolean;
    fallback_html: string;
    has_structured_bullets: boolean;
}
export interface CornellPageGroup {
    page_number: number;
    circled_page: string;
    entries: CornellNoteEntry[];
    summary_topics: string;
    is_last: boolean;
}
export interface TemplateContext {
    template_id: TemplateId;
    title: string;
    metadata: RenderDocument['metadata'];
    toc: TocEntry[];
    rendered_sections: RenderedSection[];
    cornell_pages: CornellPageGroup[];
    glossary_sorted: SortedGlossaryEntry[];
    has_glossary: boolean;
    visible_revision_notes: string[];
    has_visible_revision_notes: boolean;
    stats: {
        section_count: number;
        glossary_count: number;
        estimated_pages: number;
        type_counts: Record<RenderSectionType, number>;
    };
}
/**
 * Stage D: Layout QA Validation Report.
 */
export interface LayoutQAIssue {
    check: 'orphaned_heading' | 'clipped_block' | 'sidebar_overlap' | 'toc_integrity';
    severity: 'error';
    message: string;
}
export interface LayoutQAReport {
    passed: boolean;
    page_count_rendered: number;
    issues: LayoutQAIssue[];
    checked_at: string;
}
/**
 * Stage E: Versioned Export Record.
 */
export interface ExportRecord {
    lecture_slug: string;
    version: number;
    file: string;
    file_path: string;
    meta_file: string;
    template_id: TemplateId;
    heuristic_template_id: TemplateId;
    source_render_doc_hash: string;
    size_bytes: number;
    page_count_rendered: number;
    exported_at: string;
    cached: boolean;
    storage_mode?: 'local' | 'database' | 'supabase';
    storage_path?: string;
    storage_url?: string;
    qa_report: LayoutQAReport;
}
export declare class RenderValidationError extends Error {
    readonly issues: Array<{
        field: string;
        message: string;
    }>;
    constructor(message: string, issues: Array<{
        field: string;
        message: string;
    }>);
}
export declare class LayoutQAError extends Error {
    readonly report: LayoutQAReport;
    constructor(message: string, report: LayoutQAReport);
}
