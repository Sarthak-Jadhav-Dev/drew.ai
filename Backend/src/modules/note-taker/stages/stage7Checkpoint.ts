import type { LLMProvider } from '../llmProvider.js';
import type {
  CorrectionRecord,
  DriftReport,
  LecturePage,
  PageNote,
} from '../types.js';

/**
 * Stage 7 — Periodic Hierarchical Checkpoint.
 * Re-grounds accumulated notes directly against the raw transcript span every N pages
 * to catch silent incremental drift. Any finding emits an audit-trailed correction
 * (never a silent edit) and always logs a DriftReport (even when clean).
 */
export async function runStage7Checkpoint(
  pagesSpan: LecturePage[],
  notesSpan: PageNote[],
  correctionsLog: CorrectionRecord[],
  provider: LLMProvider
): Promise<DriftReport> {
  const firstPage = pagesSpan[0].page_number;
  const lastPage = pagesSpan[pagesSpan.length - 1].page_number;
  const rawTranscriptSpan = pagesSpan.map((p) => `[P${p.page_number}] ${p.raw_text}`).join('\n');
  // Compact bulleted claims keep Stage 7 payloads lightweight on free-tier token limits
  const accumulatedNotesMarkdown = notesSpan
    .map(
      (n) =>
        `[P${n.page_number}] ` +
        n.headings
          .map((h) => {
            const snippet = h.content_markdown.replace(/\s+/g, ' ').trim().slice(0, 260);
            return `• (${h.type}) ${h.heading}: ${snippet}`;
          })
          .join('\n')
    )
    .join('\n');

  const findings = await provider.auditCheckpoint({
    pageRange: [firstPage, lastPage],
    rawTranscriptSpan,
    accumulatedNotesMarkdown,
  });

  const enrichedFindings = findings.map((finding) => {
    const record: CorrectionRecord = {
      page_number: lastPage,
      cue_phrase: `checkpoint:${finding.kind}`,
      reparandum_span: finding.description,
      repair_span: finding.suggested_fix,
      supersedes: `pages_${firstPage}_${lastPage}`,
      resolution: 'confirmed_by_checkpoint',
      reason: `Stage 7 hierarchical checkpoint flagged ${finding.kind}: ${finding.description}`,
    };
    const index = correctionsLog.push(record) - 1;
    return {
      ...finding,
      resolution_correction_index: index,
    };
  });

  return {
    checkpoint_after_page: lastPage,
    page_range: [firstPage, lastPage],
    checked_at: new Date().toISOString(),
    findings: enrichedFindings,
    status: enrichedFindings.length === 0 ? 'clean' : 'drift_corrected',
  };
}
