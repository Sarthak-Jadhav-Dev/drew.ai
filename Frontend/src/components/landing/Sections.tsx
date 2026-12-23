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
  RotateCcw,
  ShieldCheck,
  MonitorPlay,
} from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../lib/auth';
import { cn } from '../../lib/utils';
import { Accordion } from '../ui/accordion';
import { ButtonLink } from '../ui/button';
import { Logo } from '../ui/logo';
import { Marquee } from '../ui/marquee';
import { Reveal } from '../ui/reveal';

function SectionHeading({ eyebrow, title, body, className }: { eyebrow: string; title: React.ReactNode; body?: string; className?: string }) {
  return (
    <Reveal className={cn('mx-auto max-w-2xl text-center', className)}>
      <div className="text-[12px] font-medium uppercase tracking-[0.16em] text-muted">{eyebrow}</div>
      <h2 className="mt-3 text-balance text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">{title}</h2>
      {body && <p className="mt-4 text-pretty text-[17px] text-muted">{body}</p>}
    </Reveal>
  );
}

/* ---------------------------------- Subjects strip ---------------------------------- */

const SUBJECTS = [
  'Calculus I', 'Organic Chemistry', 'Linear Algebra', 'Microeconomics', 'Data Structures', 'Thermodynamics',
  'Cell Biology', 'Intro to Psychology', 'Discrete Math', 'Machine Learning', 'World History', 'Signals & Systems',
];

export function SubjectStrip() {
  return (
    <section className="border-y border-border bg-surface/50 py-8">
      <p className="mb-5 text-center text-[13px] text-muted">Built for long, dense lectures in any subject</p>
      <Marquee duration={45}>
        {SUBJECTS.map((s) => (
          <span key={s} className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-border bg-surface px-4 py-2 text-sm">
            <BookOpenText className="size-3.5 text-muted" />
            {s}
          </span>
        ))}
      </Marquee>
    </section>
  );
}

/* ---------------------------------- Bento features ---------------------------------- */

function BentoCard({ className, icon: Icon, title, body, children, delay = 0 }: {
  className?: string;
  icon: typeof Layers;
  title: string;
  body: string;
  children?: React.ReactNode;
  delay?: number;
}) {
  return (
    <Reveal delay={delay} className={cn('group relative flex flex-col overflow-hidden rounded-3xl border border-border bg-surface p-6', className)}>
      <div className="grid size-9 place-items-center rounded-xl bg-surface-2">
        <Icon className="size-4" />
      </div>
      <h3 className="mt-5 text-lg font-semibold tracking-tight">{title}</h3>
      <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{body}</p>
      {children && <div className="mt-6 flex-1">{children}</div>}
    </Reveal>
  );
}

export function BentoFeatures() {
  return (
    <section id="features" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-28">
      <SectionHeading
        eyebrow="Features"
        title={<>Notes that read like a <span className="font-serif font-normal italic">careful</span> student wrote them</>}
        body="One-pass summarizers flatten a lecture. drew.ai works through it in order and keeps what single-pass tools tend to drop."
      />

      <div className="mt-16 grid gap-4 md:grid-cols-6">
        <BentoCard
          className="md:col-span-4"
          icon={Layers}
          title="Page-by-page note-taking"
          body="The lecture is split into pages and each one is written with the previous page and a concept index in memory, so later material builds on earlier notes instead of repeating them."
        >
          <div className="flex items-end gap-2">
            {[42, 64, 50, 80, 58, 92, 70, 86].map((h, i) => (
              <motion.div
                key={i}
                initial={{ height: 8 }}
                whileInView={{ height: h }}
                viewport={{ once: true }}
                transition={{ duration: 0.8, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
                className={cn('flex-1 rounded-md', i === 5 ? 'bg-highlight' : 'bg-surface-2')}
              />
            ))}
          </div>
          <div className="mt-2 flex justify-between font-mono text-[11px] text-muted">
            <span>page 1</span>
            <span>page 8</span>
          </div>
        </BentoCard>

        <BentoCard
          className="md:col-span-2"
          icon={ShieldCheck}
          delay={0.05}
          title="Grounded citations"
          body="Every cross-reference is checked against its source before it’s kept. Links that can’t be verified are removed and logged."
        >
          <div className="space-y-2 text-[12.5px]">
            <div className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-success">
              <Check className="size-3.5" /> links → Chain Rule @ 0:25
            </div>
            <div className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-muted line-through">
              <Link2 className="size-3.5" /> refers → Product Rule
            </div>
          </div>
        </BentoCard>

        <BentoCard
          className="md:col-span-2"
          icon={RotateCcw}
          delay={0.05}
          title="Live corrections"
          body="“Wait, let me rephrase.” When a lecturer corrects themselves, the new version replaces the old one and the change is recorded."
        />

        <BentoCard
          className="md:col-span-2"
          icon={GitBranch}
          delay={0.1}
          title="Concept index"
          body="Each idea gets an entry with keywords, the page it first appeared on, and a log of how it changed during the lecture."
        />

        <BentoCard
          className="md:col-span-2"
          icon={KeyRound}
          delay={0.15}
          title="Runs without keys"
          body="A built-in local mode runs the whole pipeline end to end. Add an LLM key or a MongoDB URI whenever you want to upgrade."
        />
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
    title: 'Captions first, speech-to-text when needed',
    body: 'drew.ai pulls the video’s captions. If a video has none, it falls back to local speech recognition, so any lecture with audio works.',
    points: ['Any public YouTube link', 'Automatic fallback to local transcription', 'Timestamps kept for every line'],
  },
  {
    id: 'notes',
    icon: ListTree,
    label: 'Notes',
    title: 'Structured notes with definitions, examples and asides',
    body: 'Sections are labelled by kind, so a definition reads differently from a worked example, and exam hints are called out where the lecturer gave them.',
    points: ['Definitions, worked examples, asides', 'Cross-links checked against the transcript', 'Drift checks every few pages'],
  },
  {
    id: 'pdf',
    icon: FileDown,
    label: 'PDF',
    title: 'The same notes always give the same PDF',
    body: 'Rendering involves no AI. Pick a template, preview it instantly, and export a versioned PDF that passes an automated layout check.',
    points: ['Cornell, Outline or Concept-map layouts', 'Instant template switching', 'Versioned files: lecture_v1, _v2…'],
  },
] as const;

export function PipelineTabs() {
  const [active, setActive] = useState<(typeof TABS)[number]['id']>('transcript');
  const tab = TABS.find((t) => t.id === active)!;

  return (
    <section id="how" className="scroll-mt-24 border-y border-border bg-surface/40 py-28">
      <div className="mx-auto max-w-6xl px-6">
        <SectionHeading eyebrow="How it works" title="From a link to a PDF in three steps" />

        <div className="mx-auto mt-12 flex w-fit gap-1 rounded-full border border-border bg-surface p-1" role="tablist">
          {TABS.map((t, i) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={active === t.id}
              onClick={() => setActive(t.id)}
              className={cn('relative rounded-full px-4 py-2 text-sm font-medium transition-colors sm:px-5', active === t.id ? 'text-primary-foreground' : 'text-muted hover:text-foreground')}
            >
              {active === t.id && (
                <motion.span layoutId="pipeline-tab" className="absolute inset-0 rounded-full bg-primary" transition={{ type: 'spring', bounce: 0.2, duration: 0.5 }} />
              )}
              <span className="relative inline-flex items-center gap-2">
                <span className="font-mono text-[11px] opacity-60">0{i + 1}</span>
                {t.label}
              </span>
            </button>
          ))}
        </div>

        <div className="mt-10 grid items-center gap-10 md:grid-cols-2">
          <AnimatePresence mode="wait">
            <motion.div
              key={tab.id}
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 12 }}
              transition={{ duration: 0.3 }}
            >
              <tab.icon className="size-6" />
              <h3 className="mt-4 text-3xl font-semibold tracking-tight">{tab.title}</h3>
              <p className="mt-3 text-[16px] leading-relaxed text-muted">{tab.body}</p>
              <ul className="mt-6 space-y-2.5">
                {tab.points.map((p) => (
                  <li key={p} className="flex items-center gap-2.5 text-[15px]">
                    <span className="grid size-5 place-items-center rounded-full bg-highlight text-highlight-ink">
                      <Check className="size-3" />
                    </span>
                    {p}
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
        <motion.div key={active} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3 }}>
          {active === 'transcript' && (
            <div className="space-y-2 font-mono text-[12.5px]">
              {[
                ['00:00', 'Today we derive the Chain Rule…'],
                ['00:25', 'If y = f(g(x)) then dy/dx = …'],
                ['00:58', 'This will be on the midterm.'],
                ['01:27', 'In Leibniz notation: dy/du · du/dx'],
              ].map(([t, l], i) => (
                <motion.div key={t} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.12 }} className="flex gap-3 rounded-lg bg-surface-2 px-3 py-2.5">
                  <span className="text-muted">{t}</span>
                  <span>{l}</span>
                </motion.div>
              ))}
              <div className="pt-2 text-[11.5px] text-muted">source: captions · confidence: high</div>
            </div>
          )}
          {active === 'notes' && (
            <div className="space-y-3">
              {[
                ['definition', 'The Chain Rule', 'bg-ring/12 text-ring'],
                ['aside', 'On the midterm', 'bg-highlight text-highlight-ink'],
                ['example', 'Differentiate (3x² + 1)⁵', 'bg-success/12 text-success'],
                ['example', 'd/dx sin(x³ + 2x)', 'bg-success/12 text-success'],
              ].map(([k, t, c], i) => (
                <motion.div key={t} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.1 }} className="flex items-center gap-3 rounded-xl border border-border px-4 py-3">
                  <span className={cn('rounded-full px-2 py-0.5 text-[10.5px] font-medium', c)}>{k}</span>
                  <span className="text-sm font-medium">{t}</span>
                </motion.div>
              ))}
            </div>
          )}
          {active === 'pdf' && (
            <div className="flex items-end justify-center gap-4 py-4">
              {['v1', 'v2', 'v3'].map((v, i) => (
                <motion.div
                  key={v}
                  initial={{ opacity: 0, y: 20, rotate: (i - 1) * 4 }}
                  animate={{ opacity: 1, y: 0, rotate: (i - 1) * 4 }}
                  transition={{ delay: i * 0.1 }}
                  className="w-28 rounded-lg border border-border bg-background p-3 shadow-lg"
                >
                  <div className="h-2 w-3/4 rounded bg-foreground/80" />
                  <div className="mt-3 space-y-1.5">
                    {[100, 85, 92, 70, 88, 60].map((w, j) => (
                      <div key={j} className={cn('h-1.5 rounded', j === 2 ? 'bg-highlight' : 'bg-surface-2')} style={{ width: `${w}%` }} />
                    ))}
                  </div>
                  <div className="mt-4 font-mono text-[10px] text-muted">chain-rule_{v}.pdf</div>
                </motion.div>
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
  { name: 'Cornell', best: 'Definition-heavy lectures', layout: 'cornell' },
  { name: 'Outline', best: 'Step-by-step worked examples', layout: 'outline' },
  { name: 'Concept map sidebar', best: 'Lectures with many linked ideas', layout: 'map' },
] as const;

function TemplateThumb({ layout }: { layout: string }) {
  const line = (w: string, hl = false) => <div className={cn('h-1.5 rounded', hl ? 'bg-highlight' : 'bg-surface-2')} style={{ width: w }} />;
  return (
    <div className="aspect-[4/5] rounded-xl border border-border bg-background p-4">
      <div className="mb-3 h-2.5 w-2/3 rounded bg-foreground/80" />
      {layout === 'cornell' && (
        <div className="grid h-[80%] grid-cols-[1fr_2fr] gap-3">
          <div className="space-y-2 border-r border-border pr-3">{line('90%', true)}{line('70%')}{line('80%')}</div>
          <div className="space-y-2">{line('100%')}{line('92%')}{line('85%')}{line('95%')}{line('60%')}</div>
        </div>
      )}
      {layout === 'outline' && (
        <div className="space-y-2">
          {line('70%')}
          <div className="space-y-2 pl-4">{line('90%')}{line('80%', true)}</div>
          {line('60%')}
          <div className="space-y-2 pl-4">{line('85%')}{line('75%')}</div>
        </div>
      )}
      {layout === 'map' && (
        <div className="grid h-[80%] grid-cols-[2fr_1fr] gap-3">
          <div className="space-y-2">{line('100%')}{line('90%')}{line('95%')}{line('70%')}</div>
          <div className="relative rounded-lg bg-surface-2">
            <span className="absolute top-3 left-3 size-3 rounded-full bg-highlight" />
            <span className="absolute top-10 right-3 size-2.5 rounded-full bg-foreground/40" />
            <span className="absolute bottom-4 left-5 size-2.5 rounded-full bg-foreground/40" />
          </div>
        </div>
      )}
    </div>
  );
}

export function TemplatesShowcase() {
  return (
    <section id="templates" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-28">
      <SectionHeading
        eyebrow="Templates"
        title="Three layouts. drew.ai suggests one."
        body="drew.ai looks at what the lecture contains and suggests a layout. You can switch anytime, and the preview updates instantly."
      />
      <div className="mt-14 grid gap-5 sm:grid-cols-3">
        {TEMPLATES.map((t, i) => (
          <Reveal key={t.name} delay={i * 0.06} className="group">
            <div className="transition-transform duration-300 group-hover:-translate-y-1">
              <TemplateThumb layout={t.layout} />
            </div>
            <div className="mt-4 font-medium">{t.name}</div>
            <div className="text-sm text-muted">Best for {t.best.toLowerCase()}</div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ---------------------------------- FAQ ---------------------------------- */

const FAQ = [
  { q: 'Which videos work?', a: 'Any public YouTube video with speech. Captions are used when available; otherwise the audio is transcribed locally.' },
  { q: 'Is the PDF written by AI?', a: 'No. The notes are generated first, then rendered into a PDF by a fixed template engine. The same notes and template always produce the same layout.' },
  { q: 'What happens when the lecturer makes a mistake?', a: 'Corrections like “wait, let me rephrase” are detected. The corrected point replaces the old one in your notes, and the change is listed in the revision log.' },
  { q: 'Do I need an API key?', a: 'No. drew.ai has a built-in local mode that runs the whole pipeline. Adding an LLM key improves note quality for harder material.' },
  { q: 'Where are my notes stored?', a: 'In your account. Every lecture you process, and every PDF version you export, is kept in your library.' },
];

export function Faq() {
  return (
    <section id="faq" className="mx-auto grid max-w-6xl scroll-mt-24 gap-12 px-6 py-28 md:grid-cols-[1fr_1.5fr]">
      <Reveal>
        <div className="text-[12px] font-medium uppercase tracking-[0.16em] text-muted">FAQ</div>
        <h2 className="mt-3 text-4xl font-semibold tracking-[-0.03em]">Questions, answered.</h2>
        <p className="mt-4 text-muted">Anything else? The full README in the repository covers the pipeline stage by stage.</p>
      </Reveal>
      <Reveal delay={0.08}>
        <Accordion items={FAQ} />
      </Reveal>
    </section>
  );
}

/* ---------------------------------- CTA + footer ---------------------------------- */

export function ClosingCta() {
  const { user } = useAuth();
  return (
    <section className="px-6 pb-24">
      <Reveal className="relative mx-auto max-w-6xl overflow-hidden rounded-[32px] bg-primary px-8 py-20 text-center text-primary-foreground">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-30 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
        <h2 className="relative mx-auto max-w-2xl text-balance text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">
          Your next lecture, <span className="font-serif font-normal italic">already</span> written up.
        </h2>
        <p className="relative mx-auto mt-4 max-w-md opacity-70">Make an account and paste a link. Your first set of notes takes about a minute.</p>
        <div className="relative mt-8 flex justify-center gap-3">
          <ButtonLink to={user ? '/new' : '/signup'} variant="highlight" size="lg">
            {user ? 'New lecture' : 'Get started free'} <ArrowRight />
          </ButtonLink>
        </div>
      </Reveal>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 px-6 py-12 sm:flex-row sm:items-center">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm text-muted">Lecture videos into structured, citation-checked notes and clean PDFs.</p>
        </div>
        <nav className="flex flex-wrap gap-x-8 gap-y-3 text-sm text-muted">
          <a href="#features" className="hover:text-foreground">Features</a>
          <a href="#how" className="hover:text-foreground">How it works</a>
          <a href="#templates" className="hover:text-foreground">Templates</a>
          <a href="#faq" className="hover:text-foreground">FAQ</a>
        </nav>
      </div>
      <div className="mx-auto max-w-6xl px-6 pb-8 text-xs text-muted">© {new Date().getFullYear()} drew.ai</div>
    </footer>
  );
}
