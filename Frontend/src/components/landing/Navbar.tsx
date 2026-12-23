import { AnimatePresence, motion, useScroll, useMotionValueEvent } from 'motion/react';
import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../lib/auth';
import { cn } from '../../lib/utils';
import { ButtonLink } from '../ui/button';
import { Logo } from '../ui/logo';
import { ThemeToggle } from '../ui/theme-toggle';

const LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#how', label: 'How it works' },
  { href: '#templates', label: 'Templates' },
  { href: '#faq', label: 'FAQ' },
];

export function Navbar() {
  const { user } = useAuth();
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useMotionValueEvent(scrollY, 'change', (v) => setScrolled(v > 12));

  return (
    <header className="fixed inset-x-0 top-0 z-50 px-4 pt-3">
      <nav
        className={cn(
          'mx-auto flex h-14 max-w-6xl items-center justify-between rounded-full px-3 pl-5 transition-all duration-300',
          scrolled ? 'border border-border bg-surface/80 shadow-[0_8px_30px_-12px_rgba(0,0,0,0.18)] backdrop-blur-xl' : 'border border-transparent'
        )}
      >
        <Logo />
        <ul className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <li key={l.href}>
              <a href={l.href} className="rounded-full px-3.5 py-2 text-sm text-muted transition-colors hover:text-foreground">
                {l.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-1.5">
          <ThemeToggle />
          {user ? (
            <ButtonLink to="/home" size="sm" className="hidden sm:inline-flex">
              Open dashboard
            </ButtonLink>
          ) : (
            <>
              <ButtonLink to="/login" variant="ghost" size="sm" className="hidden sm:inline-flex">
                Log in
              </ButtonLink>
              <ButtonLink to="/signup" size="sm" className="hidden sm:inline-flex">
                Get started
              </ButtonLink>
            </>
          )}
          <button
            type="button"
            className="grid size-9 place-items-center rounded-full hover:bg-surface-2 md:hidden"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </nav>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="mx-auto mt-2 max-w-6xl rounded-3xl border border-border bg-surface p-3 shadow-xl md:hidden"
          >
            {LINKS.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-xl px-4 py-3 text-sm hover:bg-surface-2">
                {l.label}
              </a>
            ))}
            <div className="mt-2 grid grid-cols-2 gap-2">
              {user ? (
                <ButtonLink to="/home" className="col-span-2">Open dashboard</ButtonLink>
              ) : (
                <>
                  <ButtonLink to="/login" variant="secondary">Log in</ButtonLink>
                  <ButtonLink to="/signup">Get started</ButtonLink>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
