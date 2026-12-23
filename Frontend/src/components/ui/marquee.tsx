import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

/** Infinite horizontal marquee with edge fade; content is duplicated so the loop is seamless. */
export function Marquee({ children, duration = 40, className }: { children: ReactNode; duration?: number; className?: string }) {
  return (
    <div
      className={cn('group relative flex overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]', className)}
      style={{ ['--marquee-duration' as string]: `${duration}s` }}
    >
      <div className="flex w-max shrink-0 animate-marquee gap-4 group-hover:[animation-play-state:paused]">
        {children}
        <div aria-hidden className="flex gap-4">
          {children}
        </div>
      </div>
    </div>
  );
}
