import { AnimatePresence, motion } from 'motion/react';
import { FileText, Link2, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '../../lib/utils';

/** Transcript lines and the note each one produces. Content mirrors the built-in sample lecture. */
const SCRIPT = [
  {
    ts: '0:25',
    line: 'If y equals f of g of x, then dy/dx equals f′(g(x)) times g′(x).',
    note: { kind: 'definition', title: 'The Chain Rule', body: 'dy/dx = f′(g(x)) · g′(x)' },
  },
  {
    ts: '0:58',
    line: 'This formula will definitely be on the midterm exam.',
    note: { kind: 'aside', title: 'Exam flag', body: 'Don’t forget the inner derivative g′(x).' },
  },
  {
    ts: '2:23',
    line: 'Step 1: identify outer f(u) = u⁵ and inner u = 3x² + 1.',
    note: { kind: 'example', title: 'Worked example: (3x² + 1)⁵', body: 'h′(x) = 30x(3x² + 1)⁴', cite: 'links → The Chain Rule @ 0:25' },
  },
  {
    ts: '4:17',
    line: 'Wait no, let me rephrase the differentiability condition…',
    note: { kind: 'correction', title: 'Correction', body: 'g differentiable at x and f differentiable at g(x).', cite: 'supersedes earlier condition' },
  },
] as const;

const KIND_STYLES: Record<string, string> = {
  definition: 'bg-ring/12 text-ring',
  aside: 'bg-highlight text-highlight-ink',
  example: 'bg-success/12 text-success',
  correction: 'bg-danger/12 text-danger',
};

export function NotesMockup({ className }: { className?: string }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setStep((s) => (s + 1) % (SCRIPT.length + 2)), 1800);
    return () => clearInterval(t);
  }, []);

  const visible = Math.min(step, SCRIPT.length);

  return (
    <div className={cn('relative mx-auto max-w-5xl', className)}>
      <div className="absolute -inset-x-10 -top-10 bottom-0 -z-10 rounded-[48px] bg-[radial-gradient(ellipse_at_center,var(--highlight)_0%,transparent_60%)] opacity-25 blur-2xl" />
      <div className="overflow-hidden rounded-[22px] border border-border bg-surface text-left shadow-[0_40px_80px_-40px_rgba(0,0,0,0.35)]">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
          <span className="ml-3 truncate font-mono text-xs text-muted">Lecture 4 · The Chain Rule · Calculus I</span>
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-[11px] text-muted">
            <span className="size-1.5 animate-pulse rounded-full bg-success" /> taking notes
          </span>
        </div>

        <div className="grid md:grid-cols-[1fr_1.15fr]">
          {/* Transcript */}
          <div className="border-b border-border p-5 md:border-r md:border-b-0">
            <div className="mb-4 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Transcript</div>
            <ol className="space-y-3">
              {SCRIPT.map((s, i) => (
                <li
                  key={s.ts}
                  className={cn(
                    'flex gap-3 rounded-lg px-2 py-1.5 text-[13.5px] leading-snug transition-all duration-500',
                    i === visible - 1 ? 'bg-highlight/40 dark:bg-highlight/15' : '',
                    i < visible ? 'text-foreground' : 'text-muted/60'
                  )}
                >
                  <span className="shrink-0 pt-px font-mono text-[11px] text-muted">{s.ts}</span>
                  <span>{s.line}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Notes */}
          <div className="min-h-[340px] bg-background/60 p-5 md:min-h-[480px]">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Notes · Page {visible > 2 ? 2 : 1}</span>
              <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                <FileText className="size-3" /> {visible} sections
              </span>
            </div>
            <div className="space-y-2.5">
              <AnimatePresence mode="popLayout">
                {SCRIPT.slice(0, visible).map((s) => (
                  <motion.div
                    key={s.note.title}
                    layout
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    className="rounded-xl border border-border bg-surface p-3.5"
                  >
                    <div className="flex items-center gap-2">
                      <span className={cn('rounded-full px-2 py-0.5 text-[10.5px] font-medium', KIND_STYLES[s.note.kind])}>{s.note.kind}</span>
                      <span className="text-[13.5px] font-medium">{s.note.title}</span>
                    </div>
                    <div className="mt-1.5 font-mono text-[12.5px] text-muted">{s.note.body}</div>
                    {'cite' in s.note && (
                      <div className="mt-2 inline-flex items-center gap-1 text-[11px] text-ring">
                        {s.note.kind === 'correction' ? <RotateCcw className="size-3" /> : <Link2 className="size-3" />}
                        {s.note.cite}
                      </div>
                    )}
                  </motion.div>
                ))}
              </AnimatePresence>
              {visible === 0 && (
                <div className="space-y-2.5">
                  <div className="skeleton h-16 rounded-xl" />
                  <div className="skeleton h-16 rounded-xl opacity-60" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
