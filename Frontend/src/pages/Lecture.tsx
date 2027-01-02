import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  Clock,
  Download,
  FileDown,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, withAuthTokenUrl } from '../api';
import { useShell } from '../components/app/AppShell';
import { MermaidBlock, compileMermaidInDocument } from '../components/app/MermaidBlock';
import { Alert } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button, buttonClasses } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { SOURCE_LABEL, cn, formatDate, formatDuration } from '../lib/utils';
import type { PreviewResponse, StoredLecture, TemplateId, TemplateMetadata } from '../types';

type Tab = 'notes' | 'concepts' | 'revisions' | 'pdf';

const KIND_TONE: Record<string, 'info' | 'highlight' | 'success' | 'danger' | 'neutral'> = {
  definition: 'info',
  history: 'info',
  behavior: 'neutral',
  procedure: 'neutral',
  aside: 'highlight',
  example: 'success',
  correction: 'danger',
  new_topic: 'neutral',
  continuation: 'neutral',
  elaboration: 'neutral',
};

function ts(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
    : `${m}:${String(sec).padStart(2, '0')}`;
}

/** Safe inline Markdown formatter for bold, italic, and inline code (no dangerouslySetInnerHTML). */
function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={i} className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.88em]">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={i}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

/** Lightweight safe Markdown block renderer tuned for Read-mode typography (65–72ch). */
function MarkdownBlocks({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let orderedItems: string[] = [];
  let quoteLines: string[] = [];
  let tableLines: string[] = [];
  let inMermaidFence = false;
  let mermaidLines: string[] = [];

  const flushList = (key: string) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={key} className="my-2.5 space-y-1.5 pl-5 marker:text-muted list-disc">
        {listItems.map((item, idx) => (
          <li key={idx} className="pl-1 leading-[1.6] text-foreground/95">
            {renderInline(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  const flushOrdered = (key: string) => {
    if (orderedItems.length === 0) return;
    blocks.push(
      <ol key={key} className="my-2.5 space-y-1.5 pl-5 marker:text-muted list-decimal">
        {orderedItems.map((item, idx) => (
          <li key={idx} className="pl-1 leading-[1.6] text-foreground/95">
            {renderInline(item)}
          </li>
        ))}
      </ol>
    );
    orderedItems = [];
  };

  const flushTable = (key: string) => {
    if (tableLines.length < 2) {
      tableLines = [];
      return;
    }
    const splitRow = (row: string) =>
      row
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.trim());

    const headers = splitRow(tableLines[0]);
    const isSeparator = /^\|?[\s:|-]+\|?$/.test(tableLines[1]);
    const bodyRows = tableLines.slice(isSeparator ? 2 : 1).map(splitRow);
    blocks.push(
      <div key={key} className="my-3 overflow-x-auto rounded-lg border border-border">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-surface-2/80">
            <tr>
              {headers.map((h, i) => (
                <th key={i} className="border-b border-border px-3 py-2 font-semibold text-foreground">
                  {renderInline(h)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bodyRows.map((row, rIdx) => (
              <tr key={rIdx} className="border-b border-border/60 last:border-b-0">
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="px-3 py-2 align-top text-foreground/90">
                    {renderInline(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
    tableLines = [];
  };

  const flushQuote = (key: string) => {
    if (quoteLines.length === 0) return;
    blocks.push(
      <div
        key={key}
        className="my-3 rounded-lg border border-border bg-surface-2/60 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-foreground/90"
      >
        {quoteLines.map((q, idx) => (
          <div key={idx}>{renderInline(q)}</div>
        ))}
      </div>
    );
    quoteLines = [];
  };

  const flushAll = (suffix: string) => {
    flushList(`ul-${suffix}`);
    flushOrdered(`ol-${suffix}`);
    flushTable(`tbl-${suffix}`);
    flushQuote(`q-${suffix}`);
  };

  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (inMermaidFence) {
      if (line.startsWith('```')) {
        blocks.push(<MermaidBlock key={`mermaid-${idx}`} code={mermaidLines.join('\n')} />);
        mermaidLines = [];
        inMermaidFence = false;
      } else {
        mermaidLines.push(raw);
      }
      return;
    }
    if (/^```mermaid$/i.test(line)) {
      flushAll(String(idx));
      inMermaidFence = true;
      mermaidLines = [];
      return;
    }
    if (!line) {
      flushAll(String(idx));
      return;
    }
    if (line.startsWith('|') && line.includes('|', 1)) {
      flushList(`ul-${idx}`);
      flushOrdered(`ol-${idx}`);
      flushQuote(`q-${idx}`);
      tableLines.push(line);
      return;
    }
    if (line.startsWith('> ')) {
      flushList(`ul-${idx}`);
      flushOrdered(`ol-${idx}`);
      flushTable(`tbl-${idx}`);
      quoteLines.push(line.slice(2));
      return;
    }
    if (/^\d+\.\s+/.test(line)) {
      flushList(`ul-${idx}`);
      flushTable(`tbl-${idx}`);
      flushQuote(`q-${idx}`);
      orderedItems.push(line.replace(/^\d+\.\s+/, ''));
      return;
    }
    if (/^[-•]\s+/.test(line)) {
      flushOrdered(`ol-${idx}`);
      flushTable(`tbl-${idx}`);
      flushQuote(`q-${idx}`);
      listItems.push(line.replace(/^[-•]\s+/, ''));
      return;
    }
    flushAll(String(idx));
    blocks.push(
      <p key={`p-${idx}`} className="my-2 leading-[1.65] text-foreground/95">
        {renderInline(line)}
      </p>
    );
  });

  if (inMermaidFence && mermaidLines.length > 0) {
    blocks.push(<MermaidBlock key="mermaid-end" code={mermaidLines.join('\n')} />);
  }
  flushAll('end');

  return <div className="max-w-[70ch] text-[14.5px]">{blocks}</div>;
}

export default function Lecture() {
  const { id = '' } = useParams();
  const location = useLocation();
  const navState = (location.state ?? {}) as { exportError?: string; fresh?: boolean };
  const { refreshLectures } = useShell();

  const [lecture, setLecture] = useState<StoredLecture | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('notes');
  const [templates, setTemplates] = useState<TemplateMetadata[]>([]);
  const [template, setTemplate] = useState<TemplateId | undefined>();
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    api.templates().then((r) => setTemplates(r.templates)).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(
      navState.exportError
        ? `Your notes are saved, but the PDF couldn’t be made: ${navState.exportError}`
        : null
    );
    setNotice(null);
    setPreview(null);
    setTemplate(undefined);
    setTab('notes');
    api
      .getLecture(id)
      .then((l) => !cancelled && setLecture(l))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Could not open this lecture.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const loadPreview = useCallback(
    async (templateId?: TemplateId) => {
      if (!lecture) return;
      setPreviewLoading(true);
      try {
        const res = await api.preview({ lectureId: lecture.id, template_id: templateId });
        setPreview(res);
        setTemplate(res.selection.template_id);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Preview failed.');
      } finally {
        setPreviewLoading(false);
      }
    },
    [lecture]
  );

  useEffect(() => {
    if (tab === 'pdf' && lecture && !preview) void loadPreview();
  }, [tab, lecture, preview, loadPreview]);

  const exportPdf = async (skipCache = false) => {
    if (!lecture) return;
    setError(null);
    setNotice(null);
    setExporting(true);
    try {
      const rec = await api.exportPdf({ lectureId: lecture.id, template_id: template, skip_cache: skipCache });
      setLecture(await api.getLecture(lecture.id));
      await refreshLectures();
      setNotice(
        rec.cached
          ? `This PDF already existed, so ${rec.file} was reused.`
          : `Saved ${rec.file} (${rec.page_count_rendered} pages).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-8">
        <div className="skeleton h-8 w-2/3 rounded-lg" />
        <div className="skeleton h-4 w-1/3 rounded" />
        <div className="skeleton mt-6 h-10 w-full rounded-lg" />
        <div className="skeleton h-96 rounded-2xl" />
      </div>
    );
  }

  if (!lecture) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="text-2xl font-semibold">Lecture not found</h1>
        <p className="mt-2 text-muted">{error ?? 'It may have been removed, or it belongs to another account.'}</p>
        <Link to="/home" className={buttonClasses('secondary', 'md', 'mt-6')}>Back to library</Link>
      </div>
    );
  }

  const latestExport = lecture.exports?.[0];
  const sectionCount = lecture.page_notes.reduce((n, p) => n + p.headings.length, 0);
  const tabs: Array<{ id: Tab; label: string; count?: number }> = [
    { id: 'notes', label: 'Notes', count: sectionCount },
    { id: 'concepts', label: 'Concepts', count: lecture.concepts.length },
    { id: 'revisions', label: 'Revisions', count: lecture.corrections.length + lecture.stripped_citations.length },
    { id: 'pdf', label: 'PDF', count: lecture.exports?.length ?? 0 },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 sm:py-10">
      {/* Compact Read-mode Header (replaces bulky 4-card KPI grid) */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="outline">{SOURCE_LABEL[lecture.transcript_source] ?? lecture.transcript_source}</Badge>
            {lecture.timestamp_confidence === 'low' && (
              <Badge tone="danger"><AlertTriangle className="size-3" /> Timestamps approximate</Badge>
            )}
            {navState.fresh && <Badge tone="highlight">Just created</Badge>}
          </div>
          <h1 className="mt-2.5 text-balance text-2xl font-semibold tracking-[-0.025em] sm:text-3xl">
            {lecture.title}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted tabular-nums">
            <span>{lecture.course || 'General'}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" />
              {formatDuration(lecture.duration_seconds)}
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatDate(lecture.created_at)}</span>
            <span aria-hidden="true">·</span>
            <span>{lecture.page_notes.length} pages</span>
            <span aria-hidden="true">·</span>
            <span>{lecture.concepts.length} concepts</span>
            {lecture.corrections.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{lecture.corrections.length} corrections</span>
              </>
            )}
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          {latestExport && (
            <a
              href={withAuthTokenUrl(latestExport.download_url || `/api/exports/${encodeURIComponent(latestExport.file)}`)}
              target="_blank"
              rel="noreferrer"
              className={buttonClasses('secondary', 'sm')}
            >
              <Download /> Latest PDF
            </a>
          )}
          <Button size="sm" onClick={() => setTab('pdf')}>
            <FileDown /> {latestExport ? 'New PDF' : 'Make PDF'}
          </Button>
        </div>
      </div>

      {(error || notice) && (
        <div className="mt-5 space-y-2">
          {error && <Alert tone="error" onDismiss={() => setError(null)}>{error}</Alert>}
          {notice && <Alert tone="success" onDismiss={() => setNotice(null)}>{notice}</Alert>}
        </div>
      )}

      {/* Sticky Tabs */}
      <div className="sticky top-16 z-20 -mx-4 mt-6 border-b border-border bg-background/90 px-4 backdrop-blur-xl sm:-mx-8 sm:px-8">
        <div className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'relative whitespace-nowrap px-3.5 py-3 text-sm transition-colors',
                tab === t.id ? 'font-medium text-foreground' : 'text-muted hover:text-foreground'
              )}
            >
              {t.label}
              {t.count !== undefined && <span className="ml-1.5 text-xs tabular-nums text-muted">{t.count}</span>}
              {tab === t.id && (
                <motion.span
                  layoutId="lecture-tab"
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-foreground"
                />
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-7">
        {tab === 'notes' && <NotesTab lecture={lecture} />}
        {tab === 'concepts' && <ConceptsTab lecture={lecture} />}
        {tab === 'revisions' && <RevisionsTab lecture={lecture} />}
        {tab === 'pdf' && (
          <div className="space-y-6">
            <Card className="p-5">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                <h2 className="text-[15px] font-semibold">PDF Layout</h2>
                {preview && (
                  <p className="text-[13px] text-muted">
                    Suggested:{' '}
                    <span className="font-medium text-foreground">
                      {templates.find((t) => t.id === preview.selection.heuristic_template_id)?.name ??
                        preview.selection.heuristic_template_id}
                    </span>{' '}
                    — {preview.selection.heuristic_reason}
                  </p>
                )}
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {templates.map((t) => {
                  const selected = template === t.id;
                  const suggested = preview?.selection.heuristic_template_id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void loadPreview(t.id)}
                      aria-pressed={selected}
                      className={cn(
                        'rounded-xl border p-4 text-left transition-colors',
                        selected
                          ? 'border-foreground bg-surface-2'
                          : 'border-border bg-background/50 hover:border-muted'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">{t.name}</span>
                        {suggested && (
                          <Badge tone="highlight">
                            <Star className="size-3" /> Suggested
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-muted">{t.best_for}</p>
                    </button>
                  );
                })}
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => void exportPdf(false)} disabled={exporting || !template}>
                  {exporting ? <Loader2 className="animate-spin" /> : <FileDown />}
                  {exporting ? 'Making PDF…' : 'Make PDF'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void exportPdf(true)}
                  disabled={exporting || !template}
                  title="Render again even if an identical PDF exists"
                >
                  <RefreshCw /> Save as new version
                </Button>
              </div>
            </Card>

            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-5 py-3">
                <h2 className="text-sm font-semibold">Live Preview</h2>
                {preview && (
                  <span className="text-xs tabular-nums text-muted">
                    {preview.stats.section_count} sections · ~{preview.stats.estimated_pages} pages
                  </span>
                )}
              </div>
              {previewLoading || !preview ? (
                <div className="skeleton h-[640px]" />
              ) : (
                <iframe
                  ref={previewIframeRef}
                  title="PDF preview"
                  srcDoc={preview.html}
                  sandbox="allow-same-origin"
                  onLoad={() => {
                    void compileMermaidInDocument(previewIframeRef.current?.contentDocument ?? null);
                  }}
                  className="h-[720px] w-full bg-white"
                />
              )}
            </Card>

            <section>
              <h2 className="mb-3 text-[15px] font-semibold">Saved versions</h2>
              {(lecture.exports?.length ?? 0) === 0 ? (
                <p className="text-sm text-muted">No PDFs yet. Pick a layout and select Make PDF.</p>
              ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                  {lecture.exports.map((exp) => (
                    <li key={`${exp.file}-${exp.exported_at}`} className="flex items-center gap-4 px-4 py-3">
                      <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2">
                        <FileDown className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-mono text-[13px]">{exp.file}</span>
                          {exp.qa_report?.passed && <Badge tone="success">QA passed</Badge>}
                          {exp.cached && <Badge tone="outline">Cached</Badge>}
                        </div>
                        <div className="mt-0.5 text-xs tabular-nums text-muted">
                          {templates.find((t) => t.id === exp.template_id)?.name ?? exp.template_id} ·{' '}
                          {exp.page_count_rendered} pages · {Math.round(exp.size_bytes / 1024)} KB ·{' '}
                          {formatDate(exp.exported_at)}
                        </div>
                      </div>
                      <a
                        href={withAuthTokenUrl(exp.download_url || `/api/exports/${encodeURIComponent(exp.file)}`)}
                        target="_blank"
                        rel="noreferrer"
                        className={buttonClasses('ghost', 'sm')}
                      >
                        Open <ArrowUpRight />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

function NotesTab({ lecture }: { lecture: StoredLecture }) {
  if (lecture.page_notes.length === 0) {
    return <p className="text-sm text-muted">No notes were produced for this lecture.</p>;
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[188px_minmax(0,1fr)]">
      {/* Sticky Page Jump Outline Rail (Read mode navigation) */}
      <nav aria-label="Page outline" className="hidden lg:block">
        <div className="sticky top-32 space-y-1">
          <div className="mb-2 px-2.5 text-[11px] font-medium uppercase tracking-[0.1em] text-muted">
            Pages
          </div>
          {lecture.page_notes.map((page) => (
            <a
              key={page.page_number}
              href={`#lecture-page-${page.page_number}`}
              className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
            >
              <span>Page {page.page_number}</span>
              <span className="font-mono text-[11px] tabular-nums">{ts(page.timestamp_range[0])}</span>
            </a>
          ))}
        </div>
      </nav>

      {/* Open editorial reading stream (no nested boxes) */}
      <div className="space-y-12">
        {lecture.page_notes.map((page) => (
          <section
            key={page.page_number}
            id={`lecture-page-${page.page_number}`}
            className="scroll-mt-32"
          >
            <div className="mb-5 flex items-baseline gap-3 border-b border-border pb-2.5">
              <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-foreground">
                Page {page.page_number}
              </h2>
              <span className="font-mono text-xs tabular-nums text-muted">
                {ts(page.timestamp_range[0])} – {ts(page.timestamp_range[1])}
              </span>
            </div>

            <div className="divide-y divide-border/70">
              {page.headings.map((h, i) => {
                const kind = h.section_kind ?? h.type;
                return (
                  <article key={i} className="py-5 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={KIND_TONE[kind] ?? 'neutral'}>{kind.replace('_', ' ')}</Badge>
                      <h3 className="text-[16px] font-semibold tracking-[-0.015em] text-foreground">
                        {h.heading}
                      </h3>
                      {h.citation_ts && (
                        <span className="ml-auto font-mono text-xs tabular-nums text-muted">
                          {h.citation_ts}
                        </span>
                      )}
                    </div>

                    {h.callout && (
                      <div className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-highlight/55 px-2.5 py-1 text-xs font-medium text-highlight-ink dark:bg-highlight/20 dark:text-highlight">
                        <Star className="size-3 shrink-0" />
                        {h.callout}
                      </div>
                    )}

                    <div className="mt-2.5">
                      <MarkdownBlocks text={h.content_markdown} />
                    </div>

                    {h.links.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {h.links.map((l, j) => (
                          <span
                            key={j}
                            className="inline-flex items-center gap-1 rounded-full bg-ring/10 px-2.5 py-0.5 text-[11.5px] text-ring"
                          >
                            <Link2 className="size-3" /> {l.relation} → {l.concept_id} · {l.citation_ts}
                          </span>
                        ))}
                      </div>
                    )}

                    {h.supersedes && (
                      <div className="mt-3 flex items-start gap-2 text-[12.5px] text-danger">
                        <RotateCcw className="mt-0.5 size-3.5 shrink-0" />
                        <span>
                          Replaces earlier {h.supersedes.target_kind}{' '}
                          <code className="font-mono">{h.supersedes.target}</code>: {h.supersedes.reason}
                        </span>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function ConceptsTab({ lecture }: { lecture: StoredLecture }) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'superseded'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...lecture.concepts]
      .sort((a, b) => b.importance - a.importance)
      .filter((c) => {
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
        if (!q) return true;
        return (
          c.title.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          c.keywords.some((k) => k.toLowerCase().includes(q))
        );
      });
  }, [lecture.concepts, query, statusFilter]);

  if (lecture.concepts.length === 0) {
    return <p className="text-sm text-muted">No concepts were indexed.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search concepts…"
            aria-label="Search concepts"
            className="h-8 w-56 rounded-lg border border-border bg-surface pl-8 pr-2.5 text-[13px] outline-none transition-colors placeholder:text-muted/70 focus:border-ring"
          />
        </div>
        <div className="flex items-center gap-1" role="group" aria-label="Filter concepts by status">
          {(['all', 'active', 'superseded'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={cn(
                'h-8 rounded-lg px-2.5 text-xs capitalize transition-colors',
                statusFilter === st
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted hover:bg-surface-2 hover:text-foreground'
              )}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">No concepts match your filter.</p>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
          {filtered.map((c) => (
            <div key={c.concept_id} className={cn('p-5', c.status === 'superseded' && 'opacity-70')}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold tracking-tight">{c.title}</h3>
                  <code className="font-mono text-[11px] text-muted">{c.concept_id}</code>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] tabular-nums text-muted">
                    p.{c.first_page} · {Math.round(c.importance * 100)}%
                  </span>
                  <Badge tone={c.status === 'active' ? 'success' : 'danger'}>{c.status}</Badge>
                </div>
              </div>
              <p className="mt-2 max-w-[72ch] text-[13.5px] leading-relaxed text-muted">{c.description}</p>
              {c.keywords.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {c.keywords.slice(0, 8).map((k) => (
                    <Badge key={k} tone="neutral">{k}</Badge>
                  ))}
                </div>
              )}
              {c.superseded_by && (
                <div className="mt-2.5 text-xs text-danger">
                  Replaced by <code className="font-mono">{c.superseded_by}</code>
                </div>
              )}
              {c.evolution_log.length > 0 && (
                <ul className="mt-3 space-y-1 pl-4 text-xs text-muted list-disc">
                  {c.evolution_log.map((e, i) => (
                    <li key={i}>
                      <span className="font-medium text-foreground">Page {e.page}:</span> {e.change}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RevisionsTab({ lecture }: { lecture: StoredLecture }) {
  const llm = lecture.cost_summary;
  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 text-[15px] font-semibold">
          Corrections <span className="ml-1 text-xs font-normal text-muted">{lecture.corrections.length}</span>
        </h2>
        {lecture.corrections.length === 0 ? (
          <p className="text-sm text-muted">No self-corrections were detected in this lecture.</p>
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {lecture.corrections.map((c, i) => (
              <div key={i} className="p-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge tone="danger">{c.resolution}</Badge>
                  <span className="font-medium text-foreground">Page {c.page_number}</span>
                  <span className="text-muted">
                    replaces <code className="font-mono">{c.supersedes}</code>
                  </span>
                </div>
                <p className="mt-2 text-sm italic text-foreground/90">“{c.cue_phrase}”</p>
                <p className="mt-1 text-[13px] text-muted">{c.reason}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-[15px] font-semibold">
          Removed citations{' '}
          <span className="ml-1 text-xs font-normal text-muted">{lecture.stripped_citations.length}</span>
        </h2>
        {lecture.stripped_citations.length === 0 ? (
          <p className="text-sm text-muted">Every cross-reference was confirmed against the transcript.</p>
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {lecture.stripped_citations.map((s, i) => (
              <div key={i} className="px-4 py-3 text-[13.5px]">
                <span className="font-medium">Page {s.page_number}, {s.heading}:</span>{' '}
                <span className="text-muted">
                  removed link to <code className="font-mono">{s.target}</code> ({s.reason})
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-[15px] font-semibold">
          Consistency checks{' '}
          <span className="ml-1 text-xs font-normal text-muted">{lecture.drift_reports.length}</span>
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {lecture.drift_reports.map((r, i) => (
            <Card key={i} className="p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium tabular-nums">Pages {r.page_range[0]}–{r.page_range[1]}</span>
                <Badge tone={r.status === 'clean' ? 'success' : 'danger'}>
                  {r.status === 'clean' ? 'Clean' : 'Fixed'}
                </Badge>
              </div>
              <div className="mt-2 text-[13px] text-muted">
                {r.findings.length === 0
                  ? 'Notes match the transcript.'
                  : r.findings.map((f, j) => <div key={j}>• {f.description}</div>)}
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-[15px] font-semibold">Processing &amp; token breakdown</h2>
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <div className="flex flex-wrap gap-x-8 gap-y-2 border-b border-border px-4 py-3 text-sm tabular-nums">
            <span><span className="text-muted">Mode </span><code className="font-mono">{lecture.provider_mode}</code></span>
            <span><span className="text-muted">Model calls </span>{llm.total_llm_calls} / {llm.max_llm_calls}</span>
            <span><span className="text-muted">Estimated cost </span>${llm.total_estimated_cost_usd.toFixed(4)}</span>
          </div>
          {llm.by_stage.length > 0 && (
            <table className="w-full text-left text-[13px] tabular-nums">
              <thead>
                <tr className="border-b border-border text-xs text-muted">
                  <th className="px-4 py-2 font-medium">Stage</th>
                  <th className="px-4 py-2 font-medium text-right">Calls</th>
                  <th className="px-4 py-2 font-medium text-right">Est. tokens</th>
                  <th className="px-4 py-2 font-medium text-right">Est. cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {llm.by_stage.map((s) => (
                  <tr key={s.stage}>
                    <td className="px-4 py-2 font-mono text-xs">{s.stage}</td>
                    <td className="px-4 py-2 text-right">{s.calls}</td>
                    <td className="px-4 py-2 text-right">{s.estimated_tokens.toLocaleString()}</td>
                    <td className="px-4 py-2 text-right">${s.estimated_cost_usd.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
