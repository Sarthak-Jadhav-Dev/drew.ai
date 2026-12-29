import { Link } from 'react-router-dom';
import { cn } from '../../lib/utils';

export function LogoMark({ className }: { className?: string }) {
  return (
    <img
      src="/drew_logo.png"
      alt="drew.ai logo"
      className={cn('size-8 shrink-0 rounded-[10px] object-cover select-none', className)}
      draggable={false}
    />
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
