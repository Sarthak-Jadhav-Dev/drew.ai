import { motion } from 'motion/react';
import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { Logo } from '../ui/logo';
import { ThemeToggle } from '../ui/theme-toggle';

const POINTS = [
  'Notes written page by page, in lecture order',
  'Every cross-reference checked against the transcript',
  'Clean PDFs in three layouts, versioned automatically',
];

export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.05fr]">
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Logo />
          <ThemeToggle />
        </div>
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12"
        >
          <h1 className="text-3xl font-semibold tracking-[-0.03em]">{title}</h1>
          <p className="mt-2 text-[15px] text-muted">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <div className="mt-8 text-center text-sm text-muted">{footer}</div>
        </motion.div>
      </div>

      <aside className="relative hidden overflow-hidden bg-primary p-12 text-primary-foreground lg:flex lg:flex-col lg:justify-between">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-40 [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]" />
        <div className="relative text-[12px] font-medium uppercase tracking-[0.16em] opacity-60">drew.ai</div>
        <div className="relative">
          <h2 className="max-w-md text-4xl font-semibold leading-tight tracking-[-0.03em]">
            Spend the lecture listening.{' '}
            <span className="font-serif font-normal italic text-highlight">We’ll take the notes.</span>
          </h2>
          <ul className="mt-10 space-y-4">
            {POINTS.map((p, i) => (
              <motion.li
                key={p}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.2 + i * 0.1 }}
                className="flex items-center gap-3 text-[15px] opacity-90"
              >
                <span className="grid size-6 place-items-center rounded-full bg-highlight text-highlight-ink">
                  <Check className="size-3.5" />
                </span>
                {p}
              </motion.li>
            ))}
          </ul>
        </div>
        <div className="relative rounded-2xl border border-white/10 bg-white/5 p-5 font-mono text-[12.5px] backdrop-blur dark:border-black/10 dark:bg-black/5">
          <div className="opacity-50">04:17 · correction detected</div>
          <div className="mt-2">“Wait no, let me rephrase the differentiability condition…”</div>
          <div className="mt-3 text-highlight">→ supersedes earlier condition, change logged</div>
        </div>
      </aside>
    </div>
  );
}
