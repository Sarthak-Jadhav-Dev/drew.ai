import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { cn } from '../../lib/utils';

export function Alert({ tone, children, onDismiss }: { tone: 'error' | 'success'; children: React.ReactNode; onDismiss?: () => void }) {
  const Icon = tone === 'error' ? AlertCircle : CheckCircle2;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-3 rounded-xl border px-4 py-3 text-sm',
        tone === 'error' ? 'border-danger/30 bg-danger/8 text-danger' : 'border-success/30 bg-success/8 text-success'
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div className="flex-1 text-foreground">{children}</div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="text-muted hover:text-foreground">
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}
