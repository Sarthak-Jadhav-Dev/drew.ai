import { Link } from 'react-router-dom';
import { cn } from '../../lib/utils';

export function LogoMark({ className }: { className?: string }) {
  return (
    <span className={cn('relative inline-grid size-8 place-items-center rounded-[10px] bg-primary text-primary-foreground', className)}>
      <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" aria-hidden>
        <path d="M5 18.5 13.5 5.5l5 2.8L10 21H5v-2.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M5 21h14" stroke="var(--highlight)" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function Logo({ to = '/', className }: { to?: string; className?: string }) {
  return (
    <Link to={to} className={cn('inline-flex items-center gap-2.5 font-semibold tracking-tight', className)}>
      <LogoMark />
      <span className="text-[17px]">
        drew<span className="text-muted">.ai</span>
      </span>
    </Link>
  );
}
