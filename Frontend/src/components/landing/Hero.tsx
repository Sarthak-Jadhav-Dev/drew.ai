import { motion } from 'motion/react';
import { ArrowRight, Link2, Sparkles } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { isYouTubeUrl } from '../../lib/utils';
import { Badge } from '../ui/badge';
import { NotesMockup } from './NotesMockup';

const ease = [0.22, 1, 0.36, 1] as const;

export function Hero() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (url.trim() && !isYouTubeUrl(url)) {
      setError('That doesn’t look like a YouTube link.');
      return;
    }
    // Carry the link through sign-up so the user lands on the menu page with it filled in.
    navigate(user ? '/new' : '/signup', { state: { youtubeUrl: url.trim() || undefined, next: '/new' } });
  };

  return (
    <section className="relative overflow-hidden pt-32 pb-20 sm:pt-40">
      <div className="bg-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_70%)]" />
      <div className="relative mx-auto max-w-6xl px-6 text-center">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }}>
          <Badge tone="outline" className="bg-surface px-3 py-1 text-[12.5px]">
            <Sparkles className="size-3.5 text-foreground" />
            Notes that keep up when the lecturer corrects themselves
          </Badge>
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.08, ease }}
          className="mx-auto mt-6 max-w-4xl text-balance text-5xl font-semibold tracking-[-0.035em] sm:text-7xl"
        >
          Lectures in. <span className="marker">Study notes</span>{' '}
          <span className="font-serif font-normal italic tracking-normal">out.</span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.16, ease }}
          className="mx-auto mt-6 max-w-xl text-pretty text-lg text-muted"
        >
          Paste a YouTube lecture. drew.ai takes notes page by page, checks every cross-reference against the
          transcript, and hands you a clean PDF.
        </motion.p>

        <motion.form
          onSubmit={submit}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.24, ease }}
          className="mx-auto mt-9 max-w-xl"
        >
          <div className="flex items-center gap-2 rounded-full border border-border bg-surface p-1.5 pl-5 shadow-[0_12px_40px_-16px_rgba(0,0,0,0.25)] focus-within:border-ring focus-within:ring-4 focus-within:ring-ring/15">
            <Link2 className="size-4 shrink-0 text-muted" />
            <label htmlFor="hero-url" className="sr-only">YouTube lecture link</label>
            <input
              id="hero-url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setError(null);
              }}
              placeholder="youtube.com/watch?v=…"
              className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted/70"
            />
            <button
              type="submit"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition hover:opacity-90"
            >
              Take notes <ArrowRight className="size-4" />
            </button>
          </div>
          <p className="mt-3 text-[13px] text-muted" aria-live="polite">
            {error ? <span className="text-danger">{error}</span> : 'Free to try. No API keys needed to run it locally.'}
          </p>
        </motion.form>

        <motion.div
          initial={{ opacity: 0, y: 40, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.9, delay: 0.35, ease }}
          className="mt-16"
        >
          <NotesMockup />
        </motion.div>
      </div>
    </section>
  );
}
