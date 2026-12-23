import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

type Tone = 'neutral' | 'highlight' | 'success' | 'danger' | 'info' | 'outline';

const tones: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-foreground',
  highlight: 'bg-highlight text-highlight-ink',
  success: 'bg-success/12 text-success',
  danger: 'bg-danger/12 text-danger',
  info: 'bg-ring/12 text-ring',
  outline: 'border border-border text-muted',
};

export function Badge({ tone = 'neutral', className, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium', tones[tone], className)}
      {...props}
    />
  );
}
