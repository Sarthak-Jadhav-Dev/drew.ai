import { motion } from 'motion/react';
import { AlertTriangle, ArrowUpRight, Clock, Download, FileDown, GitBranch, Layers, Link2, Loader2, RefreshCw, RotateCcw, Star } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, withAuthTokenUrl } from '../api';
import { useShell } from '../components/app/AppShell';
import { Alert } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button, buttonClasses } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { SOURCE_LABEL, cn, formatDate, formatDuration } from '../lib/utils';
import type { PreviewResponse, StoredLecture, TemplateId, TemplateMetadata } from '../types';

type Tab = 'notes' | 'concepts' | 'revisions' | 'pdf';

const KIND_TONE: Record<string, 'info' | 'highlight' | 'success' | 'danger' | 'neutral'> = {
  definition: 'info',
  aside: 'highlight',
  example: 'success',
  correction: 'danger',
  new_topic: 'neutral',
  continuation: 'neutral',
  elaboration: 'neutral',
};

function ts(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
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
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    api.templates().then((r) => setTemplates(r.templates)).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(navState.exportError ? `Your notes are saved, but the PDF couldn’t be made: ${navState.exportError}` : null);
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
      setNotice(rec.cached ? `This PDF already existed, so ${rec.file} was reused.` : `Saved ${rec.file} (${rec.page_count_rendered} pages).`);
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
        <div className="grid grid-cols-4 gap-3 pt-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-24 rounded-2xl" />)}
        </div>
        <div className="skeleton h-96 rounded-2xl" />
      </div>
    );
  }

  if (!lecture) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="text-2xl font-semibold">Lecture not found</h1>
        <p className="mt-2 text-muted">{error ?? 'It may have been removed, or it belongs to another account.'}</p>
        <Link to="/home" className={buttonClasses('secondary', 'md', 'mt-6')}>Back to home</Link>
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
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="outline">{SOURCE_LABEL[lecture.transcript_source] ?? lecture.transcript_source}</Badge>
            {lecture.timestamp_confidence === 'low' && (
              <Badge tone="danger"><AlertTriangle className="size-3" /> Timestamps approximate</Badge>
            )}
            {navState.fresh && <Badge tone="highlight">Just created</Badge>}
          </div>
          <h1 className="mt-3 text-balance text-3xl font-semibold tracking-[-0.03em]">{lecture.title}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span>{lecture.course || 'No course'}</span>
            <span className="inline-flex items-center gap-1"><Clock className="size-3.5" />{formatDuration(lecture.duration_seconds)}</span>
            <span>{formatDate(lecture.created_at)}</span>
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {latestExport && (
            <a href={withAuthTokenUrl(latestExport.download_url || `/api/exports/${encodeURIComponent(latestExport.file)}`)} target="_blank" rel="noreferrer" className={buttonClasses('secondary')}>
              <Download /> Latest PDF
            </a>
          )}
          <Button onClick={() => setTab('pdf')}>
            <FileDown /> {latestExport ? 'New PDF' : 'Make PDF'}
          </Button>
        </div>
      </motion.div>

      <div className="mt-6 space-y-3">
        {error && <Alert tone="error" onDismiss={() => setError(null)}>{error}</Alert>}
        {notice && <Alert tone="success" onDismiss={() => setNotice(null)}>{notice}</Alert>}
      </div>

      {/* Stats */}
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: 'Pages', value: lecture.page_notes.length, icon: Layers },
          { label: 'Concepts', value: lecture.concepts.length, icon: GitBranch },
          { label: 'Corrections', value: lecture.corrections.length, icon: RotateCcw },
          { label: 'PDF versions', value: lecture.exports?.length ?? 0, icon: FileDown },
        ].map((s) => (
          <Card key={s.label} className="p-4">
            <div className="flex items-center justify-between text-[13px] text-muted">{s.label}<s.icon className="size-4" /></div>
            <div className="mt-2 text-2xl font-semibold tabular-nums">{s.value}</div>
          </Card>
        ))}
      </div>

      {/* Tabs */}
      <div className="sticky top-16 z-20 -mx-4 mt-8 border-b border-border bg-background/85 px-4 backdrop-blur-xl sm:-mx-8 sm:px-8">
        <div className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn('relative whitespace-nowrap px-3.5 py-3 text-sm transition-colors', tab === t.id ? 'font-medium text-foreground' : 'text-muted hover:text-foreground')}
            >
              {t.label}
              {t.count !== undefined && <span className="ml-1.5 text-xs text-muted tabular-nums">{t.count}</span>}
              {tab === t.id && <motion.span layoutId="lecture-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-foreground" />}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6">
        {tab === 'notes' && <NotesTab lecture={lecture} />}
        {tab === 'concepts' && <ConceptsTab lecture={lecture} />}
        {tab === 'revisions' && <RevisionsTab lecture={lecture} />}
        {tab === 'pdf' && (
          <div className="space-y-6">
            <Card className="p-5">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                <h2 className="font-semibold">Layout</h2>
                {preview && <p className="text-[13px] text-muted">Suggested: <span className="text-foreground">{templates.find((t) => t.id === preview.selection.heuristic_template_id)?.name ?? preview.selection.heuristic_template_id}</span>. {preview.selection.heuristic_reason}</p>}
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
                      className={cn('rounded-xl border p-4 text-left transition-all', selected ? 'border-foreground bg-surface-2' : 'border-border hover:border-muted')}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">{t.name}</span>
                        {suggested && <Badge tone="highlight"><Star className="size-3" /> Suggested</Badge>}
                      </div>
                      <p className="mt-1 text-xs text-muted">{t.best_for}</p>
                    </button>
                  );
                })}
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button onClick={() => void exportPdf(false)} disabled={exporting || !template}>
                  {exporting ? <Loader2 className="animate-spin" /> : <FileDown />}
                  {exporting ? 'Making PDF…' : 'Make PDF'}
                </Button>
                <Button variant="secondary" onClick={() => void exportPdf(true)} disabled={exporting || !template} title="Render again even if an identical PDF exists">
                  <RefreshCw /> Save as new version
                </Button>
              </div>
            </Card>

            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-5 py-3">
                <h2 className="text-sm font-semibold">Preview</h2>
                {preview && <span className="text-xs text-muted">{preview.stats.section_count} sections · about {preview.stats.estimated_pages} pages</span>}
              </div>
              {previewLoading || !preview ? (
                <div className="skeleton h-[640px]" />
              ) : (
                <iframe title="PDF preview" srcDoc={preview.html} sandbox="allow-same-origin" className="h-[720px] w-full bg-white" />
              )}
            </Card>

            <Card className="p-5">
              <h2 className="font-semibold">Saved versions</h2>
              {(lecture.exports?.length ?? 0) === 0 ? (
                <p className="mt-2 text-sm text-muted">No PDFs yet. Pick a layout and select Make PDF.</p>
              ) : (
                <ul className="mt-3 divide-y divide-border">
                  {lecture.exports.map((exp) => (
                    <li key={`${exp.file}-${exp.exported_at}`} className="flex items-center gap-4 py-3">
                      <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2"><FileDown className="size-4" /></div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-[13px]">{exp.file}</div>
                        <div className="text-xs text-muted">
                          {templates.find((t) => t.id === exp.template_id)?.name ?? exp.template_id} · {exp.page_count_rendered} pages · {Math.round(exp.size_bytes / 1024)} KB · {formatDate(exp.exported_at)}
                        </div>
                      </div>
                      <a href={withAuthTokenUrl(exp.download_url || `/api/exports/${encodeURIComponent(exp.file)}`)} target="_blank" rel="noreferrer" className={buttonClasses('ghost', 'sm')}>
                        Open <ArrowUpRight />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

function NotesTab({ lecture }: { lecture: StoredLecture }) {
  if (lecture.page_notes.length === 0) return <p className="text-sm text-muted">No notes were produced for this lecture.</p>;
  return (
    <div className="space-y-10">
      {lecture.page_notes.map((page) => (
        <section key={page.page_number}>
          <div className="mb-3 flex items-baseline gap-3">
            <h2 className="text-sm font-semibold">Page {page.page_number}</h2>
            <span className="font-mono text-xs text-muted">{ts(page.timestamp_range[0])}–{ts(page.timestamp_range[1])}</span>
            <div className="h-px flex-1 bg-border" />
          </div>
          <div className="space-y-3">
            {page.headings.map((h, i) => {
              const kind = h.section_kind ?? h.type;
              return (
                <Card key={i} className="p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={KIND_TONE[kind] ?? 'neutral'}>{kind.replace('_', ' ')}</Badge>
                    <h3 className="font-semibold tracking-tight">{h.heading}</h3>
                    {h.citation_ts && <span className="ml-auto font-mono text-xs text-muted">{h.citation_ts}</span>}
                  </div>
                  {h.callout && (
                    <div className="mt-3 flex items-start gap-2 rounded-lg bg-highlight/50 px-3 py-2 text-[13px] text-foreground dark:bg-highlight/15">
                      <Star className="mt-0.5 size-3.5 shrink-0" /> {h.callout}
                    </div>
                  )}
                  <div className="mt-3 whitespace-pre-wrap text-[14.5px] leading-relaxed">{h.content_markdown}</div>
                  {h.links.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {h.links.map((l, j) => (
                        <span key={j} className="inline-flex items-center gap-1 rounded-full bg-ring/10 px-2.5 py-0.5 text-[11.5px] text-ring">
                          <Link2 className="size-3" /> {l.relation} → {l.concept_id} · {l.citation_ts}
                        </span>
                      ))}
                    </div>
                  )}
                  {h.supersedes && (
                    <div className="mt-3 flex items-start gap-2 text-[12.5px] text-danger">
                      <RotateCcw className="mt-0.5 size-3.5 shrink-0" />
                      <span>Replaces earlier {h.supersedes.target_kind} <code className="font-mono">{h.supersedes.target}</code>: {h.supersedes.reason}</span>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function ConceptsTab({ lecture }: { lecture: StoredLecture }) {
  if (lecture.concepts.length === 0) return <p className="text-sm text-muted">No concepts were indexed.</p>;
  const sorted = [...lecture.concepts].sort((a, b) => b.importance - a.importance);
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {sorted.map((c) => (
        <Card key={c.concept_id} className={cn('p-5', c.status === 'superseded' && 'opacity-70')}>
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-semibold tracking-tight">{c.title}</h3>
            <Badge tone={c.status === 'active' ? 'success' : 'danger'}>{c.status}</Badge>
          </div>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{c.description}</p>
          <div className="mt-4">
            <div className="flex justify-between text-[11.5px] text-muted"><span>Importance</span><span>{Math.round(c.importance * 100)}%</span></div>
            <div className="mt-1 h-1.5 rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-foreground" style={{ width: `${Math.round(c.importance * 100)}%` }} />
            </div>
          </div>
          {c.keywords.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {c.keywords.slice(0, 8).map((k) => <Badge key={k} tone="neutral">{k}</Badge>)}
            </div>
          )}
          <div className="mt-4 text-xs text-muted">
            First seen on page {c.first_page}
            {c.superseded_by && <> · replaced by <code className="font-mono">{c.superseded_by}</code></>}
          </div>
          {c.evolution_log.length > 0 && (
            <ul className="mt-3 space-y-1 border-l-2 border-border pl-3 text-xs text-muted">
              {c.evolution_log.map((e, i) => <li key={i}>Page {e.page}: {e.change}</li>)}
            </ul>
          )}
        </Card>
      ))}
    </div>
  );
}

function RevisionsTab({ lecture }: { lecture: StoredLecture }) {
  const llm = lecture.cost_summary;
  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 font-semibold">Corrections <span className="text-sm font-normal text-muted">{lecture.corrections.length}</span></h2>
        {lecture.corrections.length === 0 ? (
          <p className="text-sm text-muted">The lecturer didn’t correct themselves anywhere we could detect.</p>
        ) : (
          <div className="space-y-3">
            {lecture.corrections.map((c, i) => (
              <Card key={i} className="p-5">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge tone="danger">{c.resolution}</Badge>
                  <span className="font-medium">Page {c.page_number}</span>
                  <span className="text-muted">replaces <code className="font-mono">{c.supersedes}</code></span>
                </div>
                <p className="mt-2 font-serif text-lg italic">“{c.cue_phrase}”</p>
                <p className="mt-1 text-[13.5px] text-muted">{c.reason}</p>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Removed citations <span className="text-sm font-normal text-muted">{lecture.stripped_citations.length}</span></h2>
        {lecture.stripped_citations.length === 0 ? (
          <p className="text-sm text-muted">Every cross-reference was confirmed against the transcript.</p>
        ) : (
          <Card className="divide-y divide-border">
            {lecture.stripped_citations.map((s, i) => (
              <div key={i} className="p-4 text-[13.5px]">
                <span className="font-medium">Page {s.page_number}, {s.heading}:</span>{' '}
                <span className="text-muted">removed link to <code className="font-mono">{s.target}</code> ({s.reason})</span>
              </div>
            ))}
          </Card>
        )}
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Consistency checks <span className="text-sm font-normal text-muted">{lecture.drift_reports.length}</span></h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {lecture.drift_reports.map((r, i) => (
            <Card key={i} className="p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">Pages {r.page_range[0]}–{r.page_range[1]}</span>
                <Badge tone={r.status === 'clean' ? 'success' : 'danger'}>{r.status === 'clean' ? 'Clean' : 'Fixed'}</Badge>
              </div>
              <div className="mt-2 text-[13px] text-muted">
                {r.findings.length === 0 ? 'Notes match the transcript.' : r.findings.map((f, j) => <div key={j}>• {f.description}</div>)}
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Processing</h2>
        <Card className="p-5 text-sm">
          <div className="flex flex-wrap gap-x-8 gap-y-2">
            <span><span className="text-muted">Mode </span><code className="font-mono">{lecture.provider_mode}</code></span>
            <span><span className="text-muted">Model calls </span>{llm.total_llm_calls} / {llm.max_llm_calls}</span>
            <span><span className="text-muted">Estimated cost </span>${llm.total_estimated_cost_usd.toFixed(4)}</span>
          </div>
        </Card>
      </section>
    </div>
  );
}
