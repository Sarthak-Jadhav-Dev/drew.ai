import type {
  ConceptIndexEntry,
  CorrectionRecord,
  DriftReport,
  PageHeading,
  PageNote,
  RenderDocument,
  RenderSectionType,
  TimestampConfidence,
} from './types.js';
import { RenderDocumentSchema } from './types.js';
import { formatTimestamp } from './utils.js';

function mapHeadingToRenderSectionType(heading: PageHeading): RenderSectionType {
  if (heading.section_kind) {
    return heading.section_kind;
  }
  switch (heading.type) {
    case 'correction':
      return 'correction';
    case 'continuation':
      return 'continuation';
    case 'elaboration':
      return /example/i.test(heading.heading) ? 'example' : 'continuation';
    case 'new_topic':
    default:
      if (/example/i.test(heading.heading)) return 'example';
      if (/aside|exam/i.test(heading.heading)) return 'aside';
      if (/definition|rule|formula|theorem/i.test(heading.heading)) return 'definition';
      return 'continuation';
  }
}

/**
 * Module 1 Export Compiler.
 * Converts Module 1 internal schemas into the strict Module 2 Render Document contract.
 * Module 2 consumes ONLY this output and never reads Module 1 internal state.
 */
export function compileRenderDocument(input: {
  title: string;
  course?: string;
  date?: string;
  duration_seconds: number;
  timestamp_confidence: TimestampConfidence;
  page_notes: PageNote[];
  concepts: ConceptIndexEntry[];
  corrections: CorrectionRecord[];
  drift_reports: DriftReport[];
}): RenderDocument {
  const sections: RenderDocument['sections'] = [];

  for (const pageNote of input.page_notes) {
    for (const h of pageNote.headings) {
      const citation =
        h.links[0]?.citation_ts ??
        h.citation_ts ??
        formatTimestamp(pageNote.timestamp_range[0]);

      sections.push({
        heading: h.heading,
        type: mapHeadingToRenderSectionType(h),
        content_markdown: h.content_markdown,
        citation,
        callout: h.callout ?? null,
      });
    }
  }

  // Only emit active (non-superseded) concepts in main glossary; mention revision history in hidden revision_notes
  const glossary = input.concepts
    .filter((c) => c.status === 'active')
    .map((c) => ({
      term: c.title,
      definition: c.description,
      first_seen: `Page ${c.first_page}`,
    }));

  const revisionNotes: RenderDocument['revision_notes'] = [];
  for (const corr of input.corrections) {
    revisionNotes.push({
      note: `Page ${corr.page_number} (${corr.resolution}): ${corr.reason}`,
      visible: false,
    });
  }
  for (const report of input.drift_reports) {
    for (const finding of report.findings) {
      revisionNotes.push({
        note: `Checkpoint after Page ${report.checkpoint_after_page} (${finding.kind}): ${finding.description}`,
        visible: false,
      });
    }
  }

  const doc: RenderDocument = {
    title: input.title,
    metadata: {
      duration_min: Math.max(0.1, Number((input.duration_seconds / 60).toFixed(1))),
      page_count: Math.max(1, input.page_notes.length),
      date: input.date || new Date().toISOString().slice(0, 10),
      course: input.course || 'General Lecture',
      timestamp_confidence: input.timestamp_confidence,
    },
    sections,
    glossary,
    revision_notes: revisionNotes,
  };

  return RenderDocumentSchema.parse(doc);
}
