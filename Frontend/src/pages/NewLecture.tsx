import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, ArrowRight, Check, ChevronDown, FileJson, Link2, Loader2, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useShell } from '../components/app/AppShell';
import { Alert } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Field, Input, Textarea } from '../components/ui/input';
import { Loader, type LoaderVariant } from '../components/ui/loader';
import { cn, isYouTubeUrl, youTubeId } from '../lib/utils';
import type { TemplateId, TemplateMetadata } from '../types';

/**
 * Centered loader variants cycled automatically during processing.
 */
const LOADER_CYCLE: LoaderVariant[] = [
  'metaballs',
  'bars',
  'dots',
  'dot-matrix',
  'helix',
  'newton',
];

/**
 * Claude-style rotating micro-tasks shown smoothly beneath the centered loader.
 */
const STAGE_TASKS = [
  { stage: 'Stage 0', label: 'Fetching transcript captions…', hint: 'Fast caption track first, local Whisper fallback if missing' },
  { stage: 'Stage 1', label: 'Segmenting lecture into pages…', hint: 'Finding natural topic boundaries on sentence ends' },
  { stage: 'Stage 2', label: 'Scanning for live corrections…', hint: 'Detecting self-repairs and “let me rephrase” cues' },
  { stage: 'Stage 3', label: 'Retrieving Concept Index context…', hint: 'Linking prior definitions, formulas, and Page N−1 flow' },
  { stage: 'Stage 4', label: 'Synthesizing notes page by page…', hint: 'Preserving worked examples, equations, and exam asides' },
  { stage: 'Stage 5', label: 'Verifying citation grounding…', hint: 'Checking every cross-reference against its source' },
  { stage: 'Stage 6', label: 'Committing atomic page snapshots…', hint: 'Saving Concept Index evolution and checkpoint state' },
  { stage: 'Stage 7', label: 'Running periodic drift audit…', hint: 'Cross-checking notes directly against raw transcript' },
  { stage: 'Stages A–E', label: 'Rendering deterministic PDF layout…', hint: 'Applying template, Layout QA checks, and versioning' },
];

type Mode = 'youtube' | 'sample' | 'json';

export default function NewLecture() {
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshLectures } = useShell();
  const prefill = (location.state as { youtubeUrl?: string } | null)?.youtubeUrl ?? '';

  const [url, setUrl] = useState(prefill);
  const [title, setTitle] = useState('');
  const [course, setCourse] = useState('');
  const [templateId, setTemplateId] = useState<TemplateId | 'auto'>('auto');
  const [exportPdf, setExportPdf] = useState(true);
  const [showDetails, setShowDetails] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [rawJson, setRawJson] = useState('');
  const [templates, setTemplates] = useState<TemplateMetadata[]>([]);

  const [running, setRunning] = useState<Mode | null>(null);
  const [checkingCaptions, setCheckingCaptions] = useState(false);
  const [noCaptionWarning, setNoCaptionWarning] = useState<{ url: string; reason?: string } | null>(null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.templates().then((r) => setTemplates(r.templates)).catch(() => {});
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!running) return;
    setStep(0);
    const intervalMs = running === 'youtube' ? 3200 : 1100;
    const t = setInterval(() => setStep((s) => (s + 1) % STAGE_TASKS.length), intervalMs);
    return () => clearInterval(t);
  }, [running]);

  const videoId = isYouTubeUrl(url) ? youTubeId(url) : null;
  const urlInvalid = url.trim().length > 0 && !videoId;

  const finish = async (lectureId: string, exportError?: string | null) => {
    await refreshLectures();
    navigate(`/lectures/${lectureId}`, { state: { exportError: exportError ?? undefined, fresh: true } });
  };

  const startYouTubePipeline = async (ytUrl: string) => {
    setError(null);
    setNoCaptionWarning(null);
    setRunning('youtube');
    // Refresh sidebar shortly after starting so the new YouTube job appears in Recent executions
    const pollTimer = setTimeout(() => void refreshLectures(), 1500);
    try {
      const res = await api.runFullPipeline({
        youtubeUrl: ytUrl,
        title: title.trim() || undefined,
        course: course.trim() || undefined,
        template_id: templateId === 'auto' ? undefined : templateId,
        exportPdf,
      });
      await finish(res.lecture.id, res.export_error);
    } catch (err) {
      await refreshLectures();
      setError(err instanceof Error ? err.message : 'Something went wrong while processing this video.');
      setRunning(null);
    } finally {
      clearTimeout(pollTimer);
    }
  };

  const submitYouTube = async (e: FormEvent) => {
    e.preventDefault();
    if (!videoId) {
      setError('Paste a full YouTube link, like https://www.youtube.com/watch?v=…');
      return;
    }
    const ytUrl = url.trim();
    setError(null);
    setCheckingCaptions(true);
    try {
      const check = await api.checkCaptions(ytUrl);
      if (check.has_captions) {
        setCheckingCaptions(false);
        await startYouTubePipeline(ytUrl);
        return;
      }
      // No captions available -> ask user before downloading audio & running Whisper
      setNoCaptionWarning({ url: ytUrl, reason: check.reason });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check captions for this video.');
    } finally {
      setCheckingCaptions(false);
    }
  };

  const runSample = async () => {
    setError(null);
    setRunning('sample');
    try {
      const res = await api.runFullPipeline({ useSample: true, template_id: templateId === 'auto' ? undefined : templateId, exportPdf });
      await finish(res.lecture.id, res.export_error);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The sample lecture could not be processed.');
      setRunning(null);
    }
  };

  const runJson = async () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      setError('That transcript isn’t valid JSON.');
      return;
    }
    setError(null);
    setRunning('json');
    try {
      const lecture = await api.runJsonNoteTaker(parsed);
      await finish(lecture.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The transcript could not be processed.');
      setRunning(null);
    }
  };

  return (
    <div className="relative mx-auto max-w-3xl px-4 py-10 sm:px-8 sm:py-14">
      <div className="bg-grid pointer-events-none absolute inset-x-0 top-0 -z-10 h-80 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />

      <AnimatePresence mode="wait">
        {running ? (
          <ProcessingView key="processing" step={step} mode={running} videoId={videoId} />
        ) : (
          <motion.div key="form" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.35 }}>
            <div className="text-center">
              <h1 className="text-balance text-3xl font-semibold tracking-[-0.03em] sm:text-[40px]">
                Paste a lecture. <span className="font-serif font-normal italic">Get notes.</span>
              </h1>
              <p className="mt-3 text-muted">Any public YouTube video with speech. Long lectures take a few minutes.</p>
            </div>

            {error && (
              <div className="mt-8">
                <Alert tone="error" onDismiss={() => setError(null)}>{error}</Alert>
              </div>
            )}

            <form onSubmit={(e) => void submitYouTube(e)} className="mt-8">
              <Card className="overflow-hidden p-2 shadow-[0_24px_60px_-32px_rgba(0,0,0,0.35)] focus-within:border-ring focus-within:ring-4 focus-within:ring-ring/15">
                <div className="flex items-center gap-3 px-3">
                  <Link2 className="size-5 shrink-0 text-muted" />
                  <label htmlFor="yt-url" className="sr-only">YouTube link</label>
                  <input
                    ref={inputRef}
                    id="yt-url"
                    type="url"
                    inputMode="url"
                    value={url}
                    onChange={(e) => {
                      setUrl(e.target.value);
                      setError(null);
                    }}
                    placeholder="https://www.youtube.com/watch?v=…"
                    aria-invalid={urlInvalid}
                    aria-describedby="yt-url-hint"
                    className="h-14 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted/60"
                  />
                  {url && (
                    <button type="button" onClick={() => setUrl('')} aria-label="Clear link" className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2">
                      <X className="size-4" />
                    </button>
                  )}
                </div>

                <AnimatePresence>
                  {videoId && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                      <div className="mx-2 mb-2 flex items-center gap-4 rounded-xl bg-surface-2 p-2.5">
                        <img src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`} alt="" className="h-14 w-24 rounded-lg object-cover" />
                        <div className="min-w-0 text-sm">
                          <div className="flex items-center gap-1.5 font-medium">
                            <Check className="size-4 text-success" /> Video found
                          </div>
                          <div className="truncate font-mono text-xs text-muted">{videoId}</div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="flex flex-wrap items-center gap-2 border-t border-border px-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowDetails((s) => !s)}
                    aria-expanded={showDetails}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] text-muted hover:bg-surface-2 hover:text-foreground"
                  >
                    Options <ChevronDown className={cn('size-3.5 transition-transform', showDetails && 'rotate-180')} />
                  </button>
                  <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full px-3 text-[13px] text-muted hover:bg-surface-2">
                    <input type="checkbox" checked={exportPdf} onChange={(e) => setExportPdf(e.target.checked)} className="size-3.5 accent-[var(--primary)]" />
                    Make a PDF right away
                  </label>
                  <Button type="submit" className="ml-auto" disabled={!url.trim() || checkingCaptions}>
                    {checkingCaptions ? (
                      <>
                        <Loader2 className="size-4 animate-spin" /> Checking transcript…
                      </>
                    ) : (
                      <>
                        Take notes <ArrowRight />
                      </>
                    )}
                  </Button>
                </div>

                <AnimatePresence initial={false}>
                  {showDetails && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                      <div className="grid gap-4 p-3 pt-4 sm:grid-cols-2">
                        <Field label="Title" hint="Optional" htmlFor="title">
                          <Input id="title" placeholder="Lecture 4: The Chain Rule" value={title} onChange={(e) => setTitle(e.target.value)} />
                        </Field>
                        <Field label="Course" hint="Optional" htmlFor="course">
                          <Input id="course" placeholder="Calculus I" value={course} onChange={(e) => setCourse(e.target.value)} />
                        </Field>
                        <div className="sm:col-span-2">
                          <div className="mb-1.5 text-[13px] font-medium">PDF layout</div>
                          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="PDF layout">
                            {[{ id: 'auto' as const, name: 'Suggest for me' }, ...templates].map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                role="radio"
                                aria-checked={templateId === t.id}
                                onClick={() => setTemplateId(t.id)}
                                title={'description' in t ? t.description : 'drew.ai picks the layout based on what the lecture contains.'}
                                className={cn(
                                  'rounded-full border px-3.5 py-1.5 text-[13px] transition-colors',
                                  templateId === t.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted hover:text-foreground'
                                )}
                              >
                                {t.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </Card>
              <p id="yt-url-hint" className={cn('mt-2.5 pl-2 text-[13px]', urlInvalid ? 'text-danger' : 'text-muted')}>
                {urlInvalid ? 'That doesn’t look like a YouTube video link yet.' : 'Works with youtube.com/watch, youtu.be, Shorts and live links.'}
              </p>
            </form>

            {/* Alternatives */}
            <div className="mt-12">
              <div className="flex items-center gap-4 text-xs uppercase tracking-[0.14em] text-muted">
                <div className="h-px flex-1 bg-border" /> or <div className="h-px flex-1 bg-border" />
              </div>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => void runSample()}
                  className="group flex items-start gap-4 rounded-2xl border border-border bg-surface p-5 text-left transition-all hover:-translate-y-0.5 hover:shadow-[0_16px_40px_-24px_rgba(0,0,0,0.35)]"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-highlight text-highlight-ink">
                    <Sparkles className="size-4" />
                  </span>
                  <span>
                    <span className="block font-medium">Try the sample lecture</span>
                    <span className="mt-0.5 block text-[13px] text-muted">Calculus I: The Chain Rule, with a live correction. Takes seconds.</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowJson((s) => !s)}
                  aria-expanded={showJson}
                  className="group flex items-start gap-4 rounded-2xl border border-border bg-surface p-5 text-left transition-all hover:-translate-y-0.5 hover:shadow-[0_16px_40px_-24px_rgba(0,0,0,0.35)]"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2">
                    <FileJson className="size-4" />
                  </span>
                  <span>
                    <span className="block font-medium">Paste a transcript</span>
                    <span className="mt-0.5 block text-[13px] text-muted">Already have one? Use the JSON transcript format.</span>
                  </span>
                </button>
              </div>

              <AnimatePresence initial={false}>
                {showJson && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <Card className="mt-3 p-4">
                      <Field label="Transcript JSON" hint={<code className="font-mono">{'{ video_id, title, transcript: [{ start, duration, text }] }'}</code>} htmlFor="json">
                        <Textarea
                          id="json"
                          value={rawJson}
                          onChange={(e) => setRawJson(e.target.value)}
                          placeholder='{"video_id":"abc123def45","title":"My Lecture","transcript":[{"start":0,"duration":5,"text":"Welcome…"}]}'
                        />
                      </Field>
                      <div className="mt-3 flex justify-end">
                        <Button onClick={() => void runJson()} disabled={!rawJson.trim()}>
                          Take notes from transcript
                        </Button>
                      </div>
                    </Card>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* No-transcript confirmation dialog */}
      <AnimatePresence>
        {noCaptionWarning && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="no-caption-title">
            <motion.div
              className="fixed inset-0 bg-black/45 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setNoCaptionWarning(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl"
            >
              <div className="flex items-start gap-3.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-highlight text-highlight-ink">
                  <AlertTriangle className="size-5" />
                </span>
                <div className="min-w-0">
                  <h2 id="no-caption-title" className="text-lg font-semibold tracking-tight">
                    No transcript found
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    This video doesn&apos;t have captions available. To take notes, we&apos;ll need to{' '}
                    <span className="font-medium text-foreground">download the audio and transcribe it locally</span>{' '}
                    using Whisper, which takes longer depending on the video length.
                  </p>
                  <p className="mt-3 text-sm font-medium text-foreground">
                    Do you want to continue?
                  </p>
                </div>
              </div>
              <div className="mt-6 flex items-center justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setNoCaptionWarning(null)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={() => void startYouTubePipeline(noCaptionWarning.url)}
                >
                  Continue &amp; transcribe <ArrowRight />
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ProcessingView({ step, mode, videoId }: { step: number; mode: Mode; videoId: string | null }) {
  const navigate = useNavigate();
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  const loaderVariant = LOADER_CYCLE[step % LOADER_CYCLE.length];
  const currentTask = STAGE_TASKS[step % STAGE_TASKS.length];
  const mins = Math.floor(elapsed / 60);
  const secs = elapsed % 60;
  const elapsedLabel = mins > 0 ? `${mins}m ${String(secs).padStart(2, '0')}s` : `${secs}s`;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.35 }}
      className="mx-auto flex min-h-[58vh] max-w-md flex-col items-center justify-center px-4 text-center"
      aria-live="polite"
    >
      {/* Subtle source preview chip */}
      {mode === 'youtube' && videoId && (
        <div className="mb-8 inline-flex items-center gap-2.5 rounded-full border border-border bg-surface/80 py-1.5 pl-1.5 pr-3.5 text-xs text-muted shadow-sm backdrop-blur">
          <img
            src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`}
            alt=""
            className="h-6 w-10 rounded-full object-cover"
          />
          <span className="font-mono">{videoId}</span>
        </div>
      )}

      {/* Centered rotating loader template */}
      <div className="relative flex h-24 w-24 items-center justify-center rounded-3xl border border-border/70 bg-surface shadow-[0_20px_50px_-28px_rgba(0,0,0,0.28)]">
        <AnimatePresence mode="wait">
          <motion.div
            key={loaderVariant}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="flex items-center justify-center"
          >
            <Loader variant={loaderVariant} size={48} label={currentTask.label} />
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Claude-style smoothly swapping stage task status */}
      <div className="mt-7 min-h-[76px] w-full">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentTask.stage}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center"
          >
            <span className="inline-flex items-center rounded-full bg-surface-2 px-2.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
              {currentTask.stage}
            </span>
            <p className="mt-2.5 text-[16px] font-medium tracking-[-0.01em] text-foreground">
              {currentTask.label}
            </p>
            <p className="mt-1 max-w-xs text-[13px] text-muted">{currentTask.hint}</p>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Subtle stage dot indicator & elapsed timer */}
      <div className="mt-6 flex items-center gap-1.5" aria-hidden="true">
        {STAGE_TASKS.map((t, i) => (
          <span
            key={t.stage}
            className={cn(
              'h-1.5 rounded-full transition-all duration-300',
              i === step
                ? 'w-5 bg-foreground'
                : i < step
                  ? 'w-1.5 bg-foreground/45'
                  : 'w-1.5 bg-border'
            )}
          />
        ))}
      </div>

      <p className="mt-4 font-mono text-[11px] tabular-nums text-muted">
        {mode === 'youtube' ? 'Long lectures take a few minutes' : 'Usually finishes in seconds'} · {elapsedLabel}
      </p>

      {mode === 'youtube' && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => navigate('/home')}
          >
            Run in background &amp; view recent
          </Button>
        </div>
      )}
    </motion.div>
  );
}
