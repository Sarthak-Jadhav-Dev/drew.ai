import { motion } from 'motion/react';
import { ArrowRight, ArrowUpRight, BookOpenText, FileDown, GitBranch, Layers, Link2, Loader2, Play, Sparkles, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useShell } from '../components/app/AppShell';
import { Alert } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button, ButtonLink } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { useAuth } from '../lib/auth';
import { SOURCE_LABEL, formatDate, formatDuration, isYouTubeUrl } from '../lib/utils';

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function Home() {
  const { user } = useAuth();
  const { lectures, jobs, lecturesLoading, refreshLectures } = useShell();
  const navigate = useNavigate();
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [resumingJobId, setResumingJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeJobs = jobs.filter((j) => j.status !== 'completed');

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

  const totals = lectures.reduce(
    (acc, l) => ({
      pages: acc.pages + l.page_count,
      concepts: acc.concepts + l.concept_count,
      pdfs: acc.pdfs + l.export_count,
      seconds: acc.seconds + l.duration_seconds,
    }),
    { pages: 0, concepts: 0, pdfs: 0, seconds: 0 }
  );

  const stats = [
    { label: 'Lectures', value: lectures.length, icon: BookOpenText },
    { label: 'Pages of notes', value: totals.pages, icon: Layers },
    { label: 'Concepts indexed', value: totals.concepts, icon: GitBranch },
    { label: 'PDFs exported', value: totals.pdfs, icon: FileDown },
  ];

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
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-10">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
        <p className="text-sm text-muted">{greeting()},</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
          {user?.name?.split(' ')[0]}. <span className="font-serif font-normal italic text-muted">What are we studying?</span>
        </h1>
      </motion.div>

      {/* Quick paste */}
      <motion.form
        onSubmit={submitUrl}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.05 }}
        className="mt-8"
      >
        <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-2 shadow-[0_12px_40px_-20px_rgba(0,0,0,0.25)] focus-within:border-ring focus-within:ring-4 focus-within:ring-ring/15 sm:flex-row sm:items-center sm:rounded-full sm:pl-5">
          <div className="flex flex-1 items-center gap-3 px-3 sm:px-0">
            <Link2 className="size-4 shrink-0 text-muted" />
            <label htmlFor="quick-url" className="sr-only">YouTube lecture link</label>
            <input
              id="quick-url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setUrlError(null);
              }}
              placeholder="Paste a YouTube lecture link"
              className="h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted/70"
            />
          </div>
          <Button type="submit" className="h-11 sm:h-10">
            Continue <ArrowRight />
          </Button>
        </div>
        {urlError && <p className="mt-2 pl-5 text-[13px] text-danger">{urlError}</p>}
      </motion.form>

      {error && (
        <div className="mt-6">
          <Alert tone="error" onDismiss={() => setError(null)}>{error}</Alert>
        </div>
      )}

      {/* Stats */}
      <div className="mt-10 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s, i) => (
          <motion.div key={s.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 + i * 0.05 }}>
            <Card className="p-5">
              <div className="flex items-center justify-between text-muted">
                <span className="text-[13px]">{s.label}</span>
                <s.icon className="size-4" />
              </div>
              <div className="mt-3 text-3xl font-semibold tabular-nums tracking-tight">{lecturesLoading ? '–' : s.value}</div>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Active / Paused / Failed Executions */}
      {activeJobs.length > 0 && (
        <section className="mt-10">
          <div className="mb-3 flex items-end justify-between">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Recent executions</h2>
              <p className="text-sm text-muted">In-progress or paused runs saved automatically so you can resume anytime</p>
            </div>
          </div>
          <div className="space-y-2.5">
            {activeJobs.map((j) => (
              <Card key={j.job_id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium">{j.title}</span>
                    <Badge tone={j.status === 'failed' ? 'danger' : j.status === 'paused' ? 'highlight' : 'outline'}>
                      {j.status === 'running' && <Loader2 className="mr-1 inline size-3 animate-spin" />}
                      {j.status}
                    </Badge>
                    <span className="font-mono text-xs text-muted">
                      {j.total_pages > 0 ? `${j.last_committed_page}/${j.total_pages} pages` : 'Fetching transcript…'}
                    </span>
                  </div>
                  {j.last_error && (
                    <p className="mt-1 truncate text-xs text-danger">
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
                        {resumingJobId === j.job_id ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
                        {resumingJobId === j.job_id ? 'Resuming…' : `Resume from p.${j.last_committed_page + 1}`}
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
                    variant="secondary"
                    onClick={() => void handleDeleteJob(j.job_id)}
                    aria-label="Remove execution"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Library */}
      <section className="mt-12">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Your lectures</h2>
            {lectures.length > 0 && (
              <p className="text-sm text-muted">{formatDuration(totals.seconds)} of lectures turned into notes</p>
            )}
          </div>
          <ButtonLink to="/new" variant="secondary" size="sm">
            New lecture
          </ButtonLink>
        </div>

        {lecturesLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-40 rounded-2xl" />
            ))}
          </div>
        ) : lectures.length === 0 ? (
          <Card className="flex flex-col items-center px-6 py-16 text-center">
            <div className="grid size-12 place-items-center rounded-2xl bg-highlight text-highlight-ink">
              <Sparkles className="size-5" />
            </div>
            <h3 className="mt-5 text-lg font-semibold">No lectures yet</h3>
            <p className="mt-1.5 max-w-sm text-sm text-muted">
              Paste a YouTube link above, or run the built-in Calculus lecture to see what the notes look like.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Button variant="highlight" onClick={() => void runSample()} disabled={sampleBusy}>
                {sampleBusy && <Loader2 className="animate-spin" />}
                {sampleBusy ? 'Processing sample…' : 'Try the sample lecture'}
              </Button>
              <ButtonLink to="/new" variant="secondary">Paste a link</ButtonLink>
            </div>
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {lectures.map((l, i) => (
              <motion.div key={l.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }}>
                <Link
                  to={`/lectures/${l.id}`}
                  className="group flex h-full flex-col rounded-2xl border border-border bg-surface p-5 transition-all hover:-translate-y-0.5 hover:shadow-[0_16px_40px_-24px_rgba(0,0,0,0.35)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <Badge tone="outline">{SOURCE_LABEL[l.transcript_source] ?? l.transcript_source}</Badge>
                    <ArrowUpRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                  </div>
                  <h3 className="mt-4 line-clamp-2 font-semibold leading-snug tracking-tight">{l.title}</h3>
                  <p className="mt-1 text-[13px] text-muted">
                    {l.course || 'No course'} · {formatDate(l.created_at)}
                  </p>
                  <div className="mt-auto flex gap-4 pt-5 text-xs text-muted">
                    <span>{l.page_count} pages</span>
                    <span>{l.concept_count} concepts</span>
                    <span>{l.export_count} PDFs</span>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
