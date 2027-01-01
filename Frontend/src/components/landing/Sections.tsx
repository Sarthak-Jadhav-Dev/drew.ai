import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  BookOpenText,
  Check,
  FileDown,
  GitBranch,
  KeyRound,
  Layers,
  Link2,
  ListTree,
  MonitorPlay,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../lib/auth';
import { cn } from '../../lib/utils';
import { Accordion } from '../ui/accordion';
import { ButtonLink } from '../ui/button';
import { Logo } from '../ui/logo';
import { Marquee } from '../ui/marquee';
import { Reveal } from '../ui/reveal';

function SectionHeading({
  title,
  body,
  className,
}: {
  title: React.ReactNode;
  body?: string;
  className?: string;
}) {
  return (
    <Reveal className={cn('mx-auto max-w-2xl text-center', className)}>
      <h2 className="text-balance text-3xl font-semibold tracking-[-0.03em] sm:text-5xl">{title}</h2>
      {body && <p className="mt-4 text-pretty text-[16.5px] leading-relaxed text-muted">{body}</p>}
    </Reveal>
  );
}

/* ---------------------------------- Subjects strip ---------------------------------- */

const SUBJECTS = [
  'Calculus I',
  'Computer Networks',
  'Linear Algebra',
  'Organic Chemistry',
  'Data Structures',
  'Thermodynamics',
  'Cell Biology',
  'Discrete Math',
  'Machine Learning',
  'Signals & Systems',
  'Microeconomics',
  'Operating Systems',
];

export function SubjectStrip() {
  return (
    <section className="border-y border-border bg-surface/50 py-7">
      <p className="mb-4 text-center text-[13px] text-muted">
        Built for dense, multi-hour lectures in any subject
      </p>
      <Marquee duration={45}>
        {SUBJECTS.map((s) => (
          <span
            key={s}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-border bg-surface px-4 py-1.5 text-[13.5px]"
          >
            <BookOpenText className="size-3.5 text-muted" />
            {s}
          </span>
        ))}
      </Marquee>
    </section>
  );
}

/* ---------------------------------- Bento features ---------------------------------- */

function BentoCard({
  className,
  icon: Icon,
  title,
  body,
  children,
  delay = 0,
}: {
  className?: string;
  icon: typeof Layers;
  title: string;
  body: string;
  children?: React.ReactNode;
  delay?: number;
}) {
  return (
    <Reveal
      delay={delay}
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-3xl border border-border bg-surface p-6',
        className
      )}
    >
      <div className="grid size-9 place-items-center rounded-xl bg-surface-2">
        <Icon className="size-4" />
      </div>
      <h3 className="mt-4 text-lg font-semibold tracking-tight">{title}</h3>
      <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{body}</p>
      {children && <div className="mt-5 flex-1">{children}</div>}
    </Reveal>
  );
}

export function BentoFeatures() {
  return (
    <section id="features" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-24">
      <SectionHeading
        title={
          <>
            Notes that read like a <span className="font-serif font-normal italic">careful</span> student wrote them
          </>
        }
        body="Single-pass summarizers flatten a lecture. drew.ai works through it page by page and preserves mechanisms, worked examples, and instructor corrections."
      />

      <div className="mt-14 grid gap-4 md:grid-cols-6">
        <BentoCard
          className="md:col-span-4"
          icon={Layers}
          title="Parallel page-by-page extraction"
          body="Long videos split cleanly at topic boundaries. Each page worker runs in parallel with bridge context and earlier cue terms, then merges in a single structured pass."
        >
          <div className="grid gap-2.5 sm:grid-cols-3">
            {[
              { p: 'Page 1', topic: 'Bipolar encoding', detail: 'AMI → 0 = baseline, 1 = invert' },
              { p: 'Page 2', topic: 'Serial transmission', detail: 'Async vs Sync vs Isochronous' },
              { p: 'Page 3', topic: 'Correction merged', detail: 'Updated AMI wander note' },
            ].map((item, idx) => (
              <div
                key={item.p}
                className={cn(
                  'rounded-xl border border-border p-3 text-left',
                  idx === 2 ? 'bg-highlight/30 dark:bg-highlight/10' : 'bg-background'
                )}
              >
                <div className="font-mono text-[10.5px] text-muted">{item.p}</div>
                <div className="mt-1 text-[13px] font-medium">{item.topic}</div>
                <div className="mt-1 text-[12px] text-muted">{item.detail}</div>
              </div>
            ))}
          </div>
        </BentoCard>

        <BentoCard
          className="md:col-span-2"
          icon={ShieldCheck}
          delay={0.04}
          title="Grounded citations"
          body="Every cross-reference is verified against its source before commit. Unsupported links are stripped and logged."
        >
          <div className="space-y-2 text-[12.5px]">
            <div className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-success">
              <Check className="size-3.5 shrink-0" />
              <span className="truncate">Chain Rule @ 0:25</span>
            </div>
            <div className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-muted line-through">
              <Link2 className="size-3.5 shrink-0" />
              <span className="truncate">Product Rule (unverified)</span>
            </div>
          </div>
        </BentoCard>

        <BentoCard
          className="md:col-span-2"
          icon={RotateCcw}
          delay={0.04}
          title="Live corrections"
          body="When a lecturer says “wait, let me rephrase,” the corrected rule supersedes the old one without deleting history."
        >
          <div className="space-y-1.5 rounded-xl border border-border bg-background p-3 text-[12px]">
            <div className="text-muted line-through">Differentiable everywhere</div>
            <div className="font-medium text-foreground">f at g(x), and g at x</div>
          </div>
        </BentoCard>

        <BentoCard
          className="md:col-span-2"
          icon={GitBranch}
          delay={0.08}
          title="Concept index"
          body="Every term gets an atomic entry with exact cue wording, first page seen, and an evolution log across the lecture."
        >
          <div className="flex flex-wrap gap-1.5 pt-1">
            {['AMI', 'Pseudoternary', 'Async framing', 'Baseline wander', 'Chain Rule'].map((term) => (
              <span
                key={term}
                className="rounded-md border border-border bg-background px-2 py-1 font-mono text-[11px] text-muted"
              >
                {term}
              </span>
            ))}
          </div>
        </BentoCard>

        <BentoCard
          className="md:col-span-2"
          icon={KeyRound}
          delay={0.12}
          title="Resumable & local-ready"
          body="Checkpoints save every completed page automatically. Hit a rate limit? Resume from the exact next page without re-billing."
        >
          <div className="rounded-xl border border-border bg-background p-3 font-mono text-[11.5px] text-muted">
            <div className="flex justify-between text-foreground">
              <span>checkpoint</span>
              <span>13 / 20</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full w-[65%] rounded-full bg-primary" />
            </div>
          </div>
        </BentoCard>
      </div>
    </section>
  );
}

/* ---------------------------------- Pipeline tabs ---------------------------------- */

const TABS = [
  {
    id: 'transcript',
    icon: MonitorPlay,
    label: 'Transcript',
    title: 'Captions first, Whisper fallback when needed',
    body: 'Checks whether captions exist in seconds. If a video has none, a confirmation dialog lets you decide before downloading audio for local Whisper transcription.',
    points: [
      'Works with youtube.com/watch, youtu.be, Shorts, and live',
      'Warns before slow local audio download',
      'Accurate float timestamps kept on every segment',
    ],
  },
  {
    id: 'notes',
    icon: ListTree,
    label: 'Notes',
    title: 'Telegraphic density with definitions, rules & asides',
    body: 'Every definition is followed immediately by its mechanism. Comparisons emit explicit advantage/disadvantage pairs, and exam hints are highlighted right where they appear.',
    points: [
      'Parallel workers with streaming per-page checkpoints',
      'One structured reduce pass + rare conflict resolution',
      'Conditional diagram specialist for visual segments',
    ],
  },
  {
    id: 'pdf',
    icon: FileDown,
    label: 'PDF',
    title: 'Deterministic HTML-to-PDF with automated QA',
    body: 'Zero AI during export. Choose Cornell, Outline, or Concept-Map Sidebar, preview live, and export tagged versioned PDFs verified for page-break integrity.',
    points: [
      'Instant switching across 3 isolated templates',
      'Automated checks for orphaned headings and overlap',
      'SHA-256 cached versioned files: _v1, _v2, _v3…',
    ],
  },
] as const;

export function PipelineTabs() {
  const [active, setActive] = useState<(typeof TABS)[number]['id']>('transcript');
  const tab = TABS.find((t) => t.id === active)!;

  return (
    <section id="how" className="scroll-mt-24 border-y border-border bg-surface/40 py-24">
      <div className="mx-auto max-w-6xl px-6">
        <SectionHeading title="From a YouTube link to a print-ready PDF" />

        <div className="mx-auto mt-10 flex w-fit gap-1 rounded-full border border-border bg-surface p-1" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={active === t.id}
              onClick={() => setActive(t.id)}
              className={cn(
                'relative rounded-full px-4 py-2 text-sm font-medium transition-colors sm:px-5',
                active === t.id ? 'text-primary-foreground' : 'text-muted hover:text-foreground'
              )}
            >
              {active === t.id && (
                <motion.span
                  layoutId="pipeline-tab"
                  className="absolute inset-0 rounded-full bg-primary"
                  transition={{ type: 'spring', bounce: 0.18, duration: 0.45 }}
                />
              )}
              <span className="relative inline-flex items-center gap-2">
                <t.icon className="size-3.5" />
                {t.label}
              </span>
            </button>
          ))}
        </div>

        <div className="mt-10 grid items-center gap-10 md:grid-cols-2">
          <AnimatePresence mode="wait">
            <motion.div
              key={tab.id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: 0.25 }}
            >
              <h3 className="text-2xl font-semibold tracking-tight sm:text-3xl">{tab.title}</h3>
              <p className="mt-3 max-w-[54ch] text-[15.5px] leading-relaxed text-muted">{tab.body}</p>
              <ul className="mt-6 space-y-2.5">
                {tab.points.map((p) => (
                  <li key={p} className="flex items-start gap-2.5 text-[14.5px]">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-highlight text-highlight-ink">
                      <Check className="size-3" />
                    </span>
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </motion.div>
          </AnimatePresence>
          <PipelineVisual active={active} />
        </div>
      </div>
    </section>
  );
}

function PipelineVisual({ active }: { active: string }) {
  return (
    <div className="relative rounded-3xl border border-border bg-surface p-6">
      <AnimatePresence mode="wait">
        <motion.div
          key={active}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.25 }}
        >
          {active === 'transcript' && (
            <div className="space-y-2 font-mono text-[12px]">
              {[
                ['00:00', 'Bipolar encoding uses three levels…'],
                ['00:25', 'AMI: 0 = baseline, 1 inverts high/low'],
                ['00:58', 'Pseudoternary is the inverse of AMI'],
                ['01:27', 'Remember: baseline wander on long 0s'],
              ].map(([t, l]) => (
                <div key={t} className="flex gap-3 rounded-lg bg-surface-2 px-3 py-2.5">
                  <span className="shrink-0 tabular-nums text-muted">{t}</span>
                  <span className="truncate">{l}</span>
                </div>
              ))}
              <div className="pt-2 text-[11px] text-muted">source: youtube_captions · confidence: high</div>
            </div>
          )}
          {active === 'notes' && (
            <div className="space-y-2.5">
              {[
                ['definition', 'AMI → 0 = baseline, 1 = invert', 'bg-ring/12 text-ring'],
                ['aside', 'Exam: long zero runs lose sync', 'bg-highlight text-highlight-ink'],
                ['example', 'Serial: Async vs Sync vs Isochronous', 'bg-success/12 text-success'],
                ['correction', 'Updated differentiability condition', 'bg-danger/12 text-danger'],
              ].map(([k, t, c]) => (
                <div key={t} className="flex items-center gap-3 rounded-xl border border-border px-3.5 py-2.5">
                  <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium capitalize', c)}>
                    {k}
                  </span>
                  <span className="truncate text-[13.5px] font-medium">{t}</span>
                </div>
              ))}
            </div>
          )}
          {active === 'pdf' && (
            <div className="grid grid-cols-3 gap-3 py-2">
              {[
                { name: 'cornell_v1.pdf', tag: 'Cornell' },
                { name: 'outline_v2.pdf', tag: 'Outline' },
                { name: 'sidebar_v3.pdf', tag: 'Sidebar' },
              ].map((doc, i) => (
                <div
                  key={doc.name}
                  className={cn(
                    'rounded-xl border border-border bg-background p-3',
                    i === 1 && 'ring-1 ring-foreground/15'
                  )}
                >
                  <div className="text-[10px] font-medium uppercase tracking-wider text-muted">{doc.tag}</div>
                  <div className="mt-1.5 text-[11px] font-semibold leading-snug text-foreground">
                    Bipolar Encoding
                  </div>
                  <div className="mt-1.5 space-y-1 text-[9.5px] leading-tight text-muted">
                    <div>• AMI → 0 baseline</div>
                    <div>• Adv: less DC</div>
                    <div>• Dis: wander</div>
                  </div>
                  <div className="mt-3 border-t border-border pt-1.5 font-mono text-[9px] text-muted">
                    {doc.name}
                  </div>
                </div>
              ))}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/* ---------------------------------- Templates ---------------------------------- */

const TEMPLATES = [
  { name: 'Cornell Notes', best: 'Balanced lectures with cues & timestamps', layout: 'cornell' },
  { name: 'Outline / Worked-Example', best: 'Step-by-step STEM derivations', layout: 'outline' },
  { name: 'Concept-Map Sidebar', best: 'Definition-heavy reference lectures', layout: 'map' },
] as const;

function TemplateThumb({ layout }: { layout: string }) {
  return (
    <div className="aspect-[4/3] rounded-2xl border border-border bg-surface p-4 text-left">
      <div className="mb-3 flex items-baseline justify-between border-b border-border pb-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-foreground">
          Lecture 4: Bipolar Encoding
        </span>
        <span className="font-mono text-[9.5px] text-muted">CS 301</span>
      </div>
      {layout === 'cornell' && (
        <div className="grid grid-cols-[1fr_2.2fr] gap-3 text-[10px] leading-snug">
          <div className="space-y-2 border-r border-border pr-2.5 text-muted">
            <div className="rounded bg-highlight/60 px-1.5 py-0.5 font-medium text-highlight-ink">
              Definition · 00:25
            </div>
            <div>Adv / Dis?</div>
          </div>
          <div className="space-y-1.5 text-foreground/85">
            <div className="font-semibold">AMI &amp; Pseudoternary</div>
            <div>• 0 = baseline, 1 = invert</div>
            <div>• Adv: less DC, better sync</div>
            <div className="text-muted">• Dis: baseline wander</div>
          </div>
        </div>
      )}
      {layout === 'outline' && (
        <div className="space-y-2 text-[10px] leading-snug">
          <div className="rounded-md border border-border bg-background p-2">
            <div className="font-semibold text-foreground">1. Chain Rule — Worked Example</div>
            <div className="mt-1 text-muted">Step 1: u = 3x² + 1 → f(u) = u⁵</div>
            <div className="text-muted">Step 2: h′(x) = 30x(3x² + 1)⁴</div>
          </div>
          <div className="rounded-md border border-border bg-highlight/25 p-2 text-foreground">
            <span className="font-semibold">Exam note:</span> multiply by g′(x)
          </div>
        </div>
      )}
      {layout === 'map' && (
        <div className="grid grid-cols-[1.9fr_1.1fr] gap-3 text-[10px] leading-snug">
          <div className="space-y-1.5 text-foreground/85">
            <div className="font-semibold">Serial Transmission</div>
            <div>• 1 bit at a time, single channel</div>
            <div>• Async → bytewise + start/stop</div>
            <div>• Sync → continuous frames</div>
          </div>
          <div className="space-y-1.5 rounded-lg border border-border bg-background p-2">
            <div className="text-[9px] font-semibold uppercase tracking-wide text-muted">Concepts</div>
            <div className="font-medium text-foreground">Async</div>
            <div className="text-muted">No clock sync needed</div>
            <div className="pt-1 font-medium text-foreground">Sync</div>
            <div className="text-muted">Higher bandwidth</div>
          </div>
        </div>
      )}
    </div>
  );
}

export function TemplatesShowcase() {
  return (
    <section id="templates" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-24">
      <SectionHeading
        title="Three layouts. Always deterministic."
        body="drew.ai suggests the best template from your lecture’s mix of definitions and worked examples. Switch templates anytime with zero extra AI calls."
      />
      <div className="mt-12 grid gap-5 sm:grid-cols-3">
        {TEMPLATES.map((t, i) => (
          <Reveal key={t.name} delay={i * 0.05} className="group">
            <div className="transition-transform duration-200 group-hover:-translate-y-0.5">
              <TemplateThumb layout={t.layout} />
            </div>
            <div className="mt-3.5 text-[15px] font-semibold tracking-tight">{t.name}</div>
            <div className="mt-0.5 text-[13.5px] text-muted">{t.best}</div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ---------------------------------- FAQ ---------------------------------- */

const FAQ = [
  {
    q: 'Which videos work?',
    a: 'Any public YouTube video with speech. Captions are checked first; if none exist, you get a confirmation dialog before downloading audio for local Whisper transcription.',
  },
  {
    q: 'Is the PDF layout generated by AI?',
    a: 'No. Notes are extracted once, then rendered deterministically by isolated HTML/CSS templates using Oswald, Poppins, and DM Sans. Same notes + same template always produce the same PDF.',
  },
  {
    q: 'What happens if a run fails or gets rate-limited mid-way?',
    a: 'Every completed page is checkpointed immediately to MongoDB. Open Home and click Resume p.X — completed pages are never re-processed or re-billed.',
  },
  {
    q: 'Do I need an API key?',
    a: 'No. drew.ai includes a local deterministic mode that runs the entire pipeline end-to-end. Add an OpenRouter key (defaulting to openrouter/free) anytime for richer LLM synthesis.',
  },
  {
    q: 'Where are my notes and PDFs stored?',
    a: 'Scoped strictly to your account in MongoDB (with an automatic in-memory fallback for local development). Every PDF export is versioned without overwriting older files.',
  },
];

export function Faq() {
  return (
    <section id="faq" className="mx-auto grid max-w-6xl scroll-mt-24 gap-12 px-6 py-24 md:grid-cols-[1fr_1.5fr]">
      <Reveal>
        <h2 className="text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">Questions, answered.</h2>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          The README in the repository documents every stage, schema, and API endpoint in full.
        </p>
      </Reveal>
      <Reveal delay={0.05}>
        <Accordion items={FAQ} />
      </Reveal>
    </section>
  );
}

/* ---------------------------------- CTA + footer ---------------------------------- */

export function ClosingCta() {
  const { user } = useAuth();
  return (
    <section className="px-6 pb-20">
      <Reveal className="relative mx-auto max-w-6xl overflow-hidden rounded-[28px] bg-primary px-8 py-16 text-center text-primary-foreground sm:py-20">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-25 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
        <h2 className="relative mx-auto max-w-2xl text-balance text-3xl font-semibold tracking-[-0.03em] sm:text-5xl">
          Your next lecture, <span className="font-serif font-normal italic">already</span> written up.
        </h2>
        <p className="relative mx-auto mt-4 max-w-md text-[15.5px] opacity-75">
          Create an account, paste a YouTube link, and get structured, citation-grounded study notes.
        </p>
        <div className="relative mt-8 flex justify-center gap-3">
          <ButtonLink to={user ? '/new' : '/signup'} variant="highlight" size="lg">
            {user ? 'New lecture' : 'Get started'} <ArrowRight />
          </ButtonLink>
        </div>
      </Reveal>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 px-6 py-10 sm:flex-row sm:items-center">
        <div>
          <Logo />
          <p className="mt-2.5 max-w-xs text-[13.5px] text-muted">
            Lecture videos into structured, citation-checked study notes and clean PDFs.
          </p>
        </div>
        <nav className="flex flex-wrap gap-x-7 gap-y-2.5 text-sm text-muted">
          <a href="#features" className="transition-colors hover:text-foreground">Features</a>
          <a href="#how" className="transition-colors hover:text-foreground">How it works</a>
          <a href="#templates" className="transition-colors hover:text-foreground">Templates</a>
          <a href="#faq" className="transition-colors hover:text-foreground">FAQ</a>
        </nav>
      </div>
      <div className="mx-auto max-w-6xl px-6 pb-8 text-xs text-muted">© {new Date().getFullYear()} drew.ai</div>
    </footer>
  );
}
