import { ArrowRight, ArrowUpRight, Loader2, Play, Search, Sparkles, Trash2, Link2, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useShell } from '../components/app/AppShell';
import { Alert } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button, ButtonLink } from '../components/ui/button';
import { SOURCE_LABEL, cn, formatDate, formatDuration, isYouTubeUrl } from '../lib/utils';

export default function Home() {
  const { lectures, jobs, lecturesLoading, refreshLectures } = useShell();
  const navigate = useNavigate();
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [resumingJobId, setResumingJobId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [error, setError] = useState<string | null>(null);

  const activeJobs = jobs.filter((j) => j.status !== 'completed');

  const totals = useMemo(
    () =>
      lectures.reduce(
        (acc, l) => ({
          pages: acc.pages + l.page_count,
          concepts: acc.concepts + l.concept_count,
          pdfs: acc.pdfs + l.export_count,
          seconds: acc.seconds + l.duration_seconds,
        }),
        { pages: 0, concepts: 0, pdfs: 0, seconds: 0 }
      ),
    [lectures]
  );

  const availableSources = useMemo(
    () => [...new Set(lectures.map((l) => l.transcript_source))],
    [lectures]
  );

  const filteredLectures = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lectures.filter((l) => {
      if (sourceFilter !== 'all' && l.transcript_source !== sourceFilter) return false;
      if (!q) return true;
      return (
        l.title.toLowerCase().includes(q) ||
        (l.course || '').toLowerCase().includes(q) ||
        (l.video_id ?? '').toLowerCase().includes(q)
      );
    });
  }, [lectures, query, sourceFilter]);

  const handleResumeJob = async (jobId: string) => {
    setError(null);
    setResumingJobId(jobId);
    try {
      const res = await api.resumeJob(jobId);
      await refreshLectures();
      if (res.lecture?.id) {
        navigate(`/lectures/${res.lecture.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resume job.');
      await refreshLectures();
    } finally {
      setResumingJobId(null);
    }
  };

  const handleDeleteJob = async (jobId: string) => {
    setError(null);
    try {
      await api.deleteJob(jobId);
      await refreshLectures();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete job.');
    }
  };

  const submitUrl = (e: FormEvent) => {
    e.preventDefault();
    if (!isYouTubeUrl(url)) {
      setUrlError('Paste a full YouTube link, like youtube.com/watch?v=…');
      return;
    }
    navigate('/new', { state: { youtubeUrl: url.trim() } });
  };

  const runSample = async () => {
    setError(null);
    setSampleBusy(true);
    try {
      const res = await api.runFullPipeline({ useSample: true });
      await refreshLectures();
      navigate(`/lectures/${res.lecture.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The sample lecture could not be processed.');
    } finally {
      setSampleBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 sm:py-10">
      {/* Compact top command header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.025em] sm:text-[28px]">Library</h1>
          <p className="mt-1 text-sm text-muted">
            {lecturesLoading
              ? 'Loading your lectures…'
              : lectures.length > 0
                ? `${formatDuration(totals.seconds)} of lectures structured into study notes`
                : 'Paste a YouTube lecture link to build your first notebook'}
          </p>
        </div>
        <ButtonLink to="/new" size="sm">
          New lecture <ArrowRight />
        </ButtonLink>
      </div>

      {/* Quick paste command bar */}
      <form onSubmit={submitUrl} className="mt-6">
        <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-1.5 shadow-[0_8px_24px_-18px_rgba(0,0,0,0.22)] transition-colors focus-within:border-ring focus-within:ring-4 focus-within:ring-ring/12 sm:flex-row sm:items-center sm:rounded-full sm:pl-4">
          <div className="flex flex-1 items-center gap-2.5 px-2.5 sm:px-0">
            <Link2 className="size-4 shrink-0 text-muted" />
            <label htmlFor="quick-url" className="sr-only">YouTube lecture link</label>
            <input
              id="quick-url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setUrlError(null);
              }}
              placeholder="Paste a YouTube lecture link to start taking notes…"
              className="h-10 min-w-0 flex-1 bg-transparent text-[14.5px] outline-none placeholder:text-muted/75"
            />
            {url && (
              <button
                type="button"
                onClick={() => setUrl('')}
                aria-label="Clear link"
                className="grid size-7 place-items-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          <Button type="submit" size="sm" className="h-10 rounded-xl px-4 sm:h-9 sm:rounded-full">
            Continue <ArrowRight />
          </Button>
        </div>
        {urlError && <p className="mt-2 pl-4 text-[13px] text-danger">{urlError}</p>}
      </form>

      {error && (
        <div className="mt-5">
          <Alert tone="error" onDismiss={() => setError(null)}>{error}</Alert>
        </div>
      )}

      {/* Hairline ledger summary (replaces generic 4-card KPI grid) */}
      <div className="mt-7 grid grid-cols-2 divide-y divide-border border-y border-border sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        {[
          { label: 'Lectures', value: lectures.length },
          { label: 'Pages of notes', value: totals.pages },
          { label: 'Concepts indexed', value: totals.concepts },
          { label: 'PDFs exported', value: totals.pdfs },
        ].map((item, idx) => (
          <div
            key={item.label}
            className={cn(
              'py-3.5 sm:px-5',
              idx === 0 && 'sm:pl-0',
              idx === 3 && 'sm:pr-0'
            )}
          >
            <div className="text-[12px] text-muted">{item.label}</div>
            <div className="mt-0.5 text-xl font-semibold tabular-nums tracking-tight">
              {lecturesLoading ? '–' : item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Active / Paused / Failed Executions */}
      {activeJobs.length > 0 && (
        <section className="mt-9">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[15px] font-semibold tracking-tight">Recent executions</h2>
            <span className="text-xs text-muted">{activeJobs.length} saved</span>
          </div>
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {activeJobs.map((j) => {
              const pct =
                j.total_pages > 0
                  ? Math.round((j.last_committed_page / j.total_pages) * 100)
                  : j.status === 'running'
                    ? 10
                    : 0;
              return (
                <div
                  key={j.job_id}
                  className="flex flex-col gap-3 p-4 transition-colors hover:bg-surface-2/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[14.5px] font-medium">{j.title}</span>
                      <Badge tone={j.status === 'failed' ? 'danger' : j.status === 'paused' ? 'highlight' : 'outline'}>
                        {j.status === 'running' && <Loader2 className="size-3 animate-spin" />}
                        {j.status}
                      </Badge>
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <div className="h-1.5 w-36 overflow-hidden rounded-full bg-surface-2 sm:w-44">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all duration-300',
                            j.status === 'failed'
                              ? 'bg-danger'
                              : j.status === 'paused'
                                ? 'bg-highlight-ink dark:bg-highlight'
                                : 'bg-ring'
                          )}
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                      <span className="font-mono text-[11.5px] tabular-nums text-muted">
                        {j.total_pages > 0
                          ? `${j.last_committed_page}/${j.total_pages} pages`
                          : 'Preparing transcript…'}
                      </span>
                    </div>
                    {j.last_error && (
                      <p className="mt-1.5 truncate text-xs text-danger">
                        Page {j.last_error.page} ({j.last_error.stage}): {j.last_error.message}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {(j.status === 'paused' || j.status === 'failed') &&
                      (j.total_pages > 0 ? (
                        <Button
                          size="sm"
                          onClick={() => void handleResumeJob(j.job_id)}
                          disabled={resumingJobId === j.job_id}
                        >
                          {resumingJobId === j.job_id ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <Play className="size-3.5" />
                          )}
                          {resumingJobId === j.job_id
                            ? 'Resuming…'
                            : `Resume p.${j.last_committed_page + 1}`}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() =>
                            navigate('/new', {
                              state: {
                                youtubeUrl:
                                  j.video_id && j.video_id !== 'unknown'
                                    ? `https://www.youtube.com/watch?v=${j.video_id}`
                                    : '',
                              },
                            })
                          }
                        >
                          <Play className="size-3.5" />
                          Retry
                        </Button>
                      ))}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleDeleteJob(j.job_id)}
                      aria-label="Remove execution"
                      title="Remove execution"
                    >
                      <Trash2 className="size-3.5 text-muted" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Completed Library */}
      <section className="mt-9">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-[15px] font-semibold tracking-tight">Completed lectures</h2>

          {lectures.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter lectures…"
                  aria-label="Filter lectures"
                  className="h-8 w-44 rounded-lg border border-border bg-surface pl-8 pr-2.5 text-[13px] outline-none transition-colors placeholder:text-muted/70 focus:border-ring sm:w-52"
                />
              </div>
              {availableSources.length > 1 && (
                <div className="flex items-center gap-1" role="group" aria-label="Filter by source">
                  <button
                    type="button"
                    onClick={() => setSourceFilter('all')}
                    className={cn(
                      'h-8 rounded-lg px-2.5 text-xs transition-colors',
                      sourceFilter === 'all'
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted hover:bg-surface-2 hover:text-foreground'
                    )}
                  >
                    All
                  </button>
                  {availableSources.map((src) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setSourceFilter(src)}
                      className={cn(
                        'h-8 rounded-lg px-2.5 text-xs transition-colors',
                        sourceFilter === src
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted hover:bg-surface-2 hover:text-foreground'
                      )}
                    >
                      {SOURCE_LABEL[src] ?? src}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {lecturesLoading ? (
          <div className="divide-y divide-border rounded-xl border border-border bg-surface">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-4 p-4">
                <div className="skeleton h-12 w-20 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-4 w-2/3 rounded" />
                  <div className="skeleton h-3 w-1/3 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : lectures.length === 0 ? (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-surface/60 px-6 py-14 text-center">
            <div className="grid size-11 place-items-center rounded-xl bg-highlight text-highlight-ink">
              <Sparkles className="size-5" />
            </div>
            <h3 className="mt-4 text-base font-semibold">No lectures yet</h3>
            <p className="mt-1 max-w-sm text-sm text-muted">
              Paste any YouTube link above, or run the built-in Calculus lecture to preview the notes and PDF layouts.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button variant="highlight" size="sm" onClick={() => void runSample()} disabled={sampleBusy}>
                {sampleBusy && <Loader2 className="animate-spin" />}
                {sampleBusy ? 'Processing sample…' : 'Try sample lecture'}
              </Button>
              <ButtonLink to="/new" variant="secondary" size="sm">
                Paste a link
              </ButtonLink>
            </div>
          </div>
        ) : filteredLectures.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface px-6 py-10 text-center text-sm text-muted">
            No lectures match “{query}”.{' '}
            <button
              type="button"
              className="font-medium text-foreground underline underline-offset-4"
              onClick={() => {
                setQuery('');
                setSourceFilter('all');
              }}
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {filteredLectures.map((l) => {
              const isYt =
                (l.transcript_source === 'youtube_captions' ||
                  l.transcript_source === 'faster_whisper_local') &&
                Boolean(l.video_id && /^[\w-]{11}$/.test(l.video_id));
              return (
                <Link
                  key={l.id}
                  to={`/lectures/${l.id}`}
                  className="group flex flex-col gap-3 p-4 transition-colors hover:bg-surface-2/55 sm:flex-row sm:items-center sm:gap-4"
                >
                  {isYt ? (
                    <img
                      src={`https://i.ytimg.com/vi/${l.video_id}/mqdefault.jpg`}
                      alt=""
                      loading="lazy"
                      className="h-14 w-24 shrink-0 rounded-lg border border-border object-cover bg-surface-2"
                    />
                  ) : (
                    <div className="grid h-14 w-24 shrink-0 place-items-center rounded-lg border border-border bg-surface-2 font-mono text-[11px] uppercase tracking-wider text-muted">
                      {SOURCE_LABEL[l.transcript_source] ?? 'Notes'}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="line-clamp-1 text-[15px] font-medium tracking-tight text-foreground group-hover:underline group-hover:decoration-border group-hover:underline-offset-4">
                        {l.title}
                      </h3>
                      <ArrowUpRight className="size-4 shrink-0 text-muted transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-muted">
                      <span>{l.course || 'General'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDuration(l.duration_seconds)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDate(l.created_at)}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-4 text-xs tabular-nums text-muted sm:pl-3">
                    <span title="Pages of notes">
                      <strong className="font-medium text-foreground">{l.page_count}</strong> p.
                    </span>
                    <span title="Indexed concepts">
                      <strong className="font-medium text-foreground">{l.concept_count}</strong> concepts
                    </span>
                    <span title="Exported PDFs">
                      <strong className="font-medium text-foreground">{l.export_count}</strong> PDF
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
