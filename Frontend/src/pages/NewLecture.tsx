import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Check, ChevronDown, FileJson, Link2, Loader2, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useShell } from '../components/app/AppShell';
import { Alert } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Field, Input, Textarea } from '../components/ui/input';
import { cn, isYouTubeUrl, youTubeId } from '../lib/utils';
import type { TemplateId, TemplateMetadata } from '../types';

/**
 * The pipeline runs as a single request, so these steps are a paced indication
 * of what the server is doing rather than live progress events.
 */
const STEPS = [
  { label: 'Fetching the transcript', hint: 'Captions first, audio transcription if needed' },
  { label: 'Writing notes page by page', hint: 'Definitions, examples and asides' },
  { label: 'Checking citations', hint: 'Every cross-reference against the transcript' },
  { label: 'Preparing your PDF layout', hint: 'Choosing a template for this lecture' },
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
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), running === 'youtube' ? 6000 : 1200);
    return () => clearInterval(t);
  }, [running]);

  const videoId = isYouTubeUrl(url) ? youTubeId(url) : null;
  const urlInvalid = url.trim().length > 0 && !videoId;

  const finish = async (lectureId: string, exportError?: string | null) => {
    await refreshLectures();
    navigate(`/lectures/${lectureId}`, { state: { exportError: exportError ?? undefined, fresh: true } });
  };

  const submitYouTube = async (e: FormEvent) => {
    e.preventDefault();
    if (!videoId) {
      setError('Paste a full YouTube link, like https://www.youtube.com/watch?v=…');
      return;
    }
    setError(null);
    setRunning('youtube');
    try {
      const res = await api.runFullPipeline({
        youtubeUrl: url.trim(),
        title: title.trim() || undefined,
        course: course.trim() || undefined,
        template_id: templateId === 'auto' ? undefined : templateId,
        exportPdf,
      });
      await finish(res.lecture.id, res.export_error);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong while processing this video.');
      setRunning(null);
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
                  <Button type="submit" className="ml-auto" disabled={!url.trim()}>
                    Take notes <ArrowRight />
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
    </div>
  );
}

function ProcessingView({ step, mode, videoId }: { step: number; mode: Mode; videoId: string | null }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }} className="mx-auto max-w-md pt-6 text-center" aria-live="polite">
      {mode === 'youtube' && videoId ? (
        <img src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`} alt="" className="mx-auto h-32 w-56 rounded-2xl object-cover shadow-lg" />
      ) : (
        <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-highlight text-highlight-ink">
          <Sparkles className="size-6" />
        </div>
      )}
      <h2 className="mt-8 text-2xl font-semibold tracking-tight">Taking notes…</h2>
      <p className="mt-2 text-sm text-muted">
        {mode === 'youtube' ? 'Keep this tab open. Long lectures can take a few minutes.' : 'This only takes a few seconds.'}
      </p>
      <ol className="mt-10 space-y-2 text-left">
        {STEPS.map((s, i) => {
          const state = i < step ? 'done' : i === step ? 'active' : 'todo';
          return (
            <li key={s.label} className={cn('flex items-center gap-4 rounded-xl border p-4 transition-colors', state === 'active' ? 'border-border bg-surface' : 'border-transparent')}>
              <span
                className={cn(
                  'grid size-7 shrink-0 place-items-center rounded-full text-xs',
                  state === 'done' && 'bg-success text-white',
                  state === 'active' && 'bg-primary text-primary-foreground',
                  state === 'todo' && 'bg-surface-2 text-muted'
                )}
              >
                {state === 'done' ? <Check className="size-3.5" /> : state === 'active' ? <Loader2 className="size-3.5 animate-spin" /> : i + 1}
              </span>
              <span>
                <span className={cn('block text-sm font-medium', state === 'todo' && 'text-muted')}>{s.label}</span>
                <span className="block text-xs text-muted">{s.hint}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </motion.div>
  );
}
