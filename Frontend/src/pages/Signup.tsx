import { ArrowRight, Check, Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../components/app/AuthLayout';
import { PasswordInput } from '../components/app/PasswordInput';
import { Alert } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Field, Input } from '../components/ui/input';
import { useAuth } from '../lib/auth';
import { cn } from '../lib/utils';
import type { AuthRedirectState } from './Login';

/** Mirrors the backend rules in Backend/src/routes/auth.ts (name ≥ 2, password 8–128). */
function passwordChecks(pw: string) {
  return [
    { label: 'At least 8 characters', ok: pw.length >= 8 },
    { label: 'A number or symbol', ok: /[\d\W_]/.test(pw) },
    { label: 'Upper and lower case', ok: /[a-z]/.test(pw) && /[A-Z]/.test(pw) },
  ];
}

export default function Signup() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const state = (useLocation().state ?? {}) as AuthRedirectState;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checks = passwordChecks(password);
  const score = checks.filter((c) => c.ok).length;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await register(name, email, password);
      navigate(state.next || '/home', { replace: true, state: { youtubeUrl: state.youtubeUrl } });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle={state.youtubeUrl ? 'One step left. Your lecture link is saved and will be ready when you’re in.' : 'Start turning lectures into notes in about a minute.'}
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" state={state} className="font-medium text-foreground underline-offset-4 hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={(e) => void submit(e)} className="space-y-5">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Full name" htmlFor="name">
          <Input id="name" autoComplete="name" placeholder="Alex Rivera" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} autoFocus />
        </Field>
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" placeholder="you@university.edu" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Password" htmlFor="password">
          <PasswordInput id="password" autoComplete="new-password" placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} maxLength={128} />
        </Field>

        {password && (
          <div className="space-y-2.5">
            <div className="flex gap-1.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className={cn('h-1 flex-1 rounded-full transition-colors', i < score ? (score === 3 ? 'bg-success' : 'bg-highlight') : 'bg-surface-2')} />
              ))}
            </div>
            <ul className="space-y-1">
              {checks.map((c) => (
                <li key={c.label} className={cn('flex items-center gap-2 text-xs', c.ok ? 'text-foreground' : 'text-muted')}>
                  <Check className={cn('size-3.5', c.ok ? 'text-success' : 'opacity-30')} />
                  {c.label}
                </li>
              ))}
            </ul>
          </div>
        )}

        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          {busy ? 'Creating account…' : 'Create account'}
          {!busy && <ArrowRight />}
        </Button>
      </form>
    </AuthLayout>
  );
}
