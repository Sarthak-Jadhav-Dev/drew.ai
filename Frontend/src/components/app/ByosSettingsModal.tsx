import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Database,
  Eye,
  EyeOff,
  HardDrive,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { cn } from '../../lib/utils';
import type { PublicStorageSettings, StorageMode, SupabaseTestResult } from '../../types';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Field, Input } from '../ui/input';

interface ByosSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onChanged?: (mode: StorageMode) => void;
}

const STORAGE_OPTIONS: Array<{
  id: StorageMode;
  label: string;
  desc: string;
  icon: typeof HardDrive;
}> = [
  {
    id: 'local',
    label: 'Local Server',
    desc: 'Saved to the server exports folder (zero setup).',
    icon: HardDrive,
  },
  {
    id: 'database',
    label: 'Database',
    desc: 'Stored inside MongoDB (survives container redeploys).',
    icon: Database,
  },
  {
    id: 'supabase',
    label: 'Supabase Storage',
    desc: 'Bring your own Supabase bucket with encrypted keys.',
    icon: Cloud,
  },
];

export function ByosSettingsModal({ open, onClose, onChanged }: ByosSettingsModalProps) {
  const [saved, setSaved] = useState<PublicStorageSettings | null>(null);
  const [mode, setMode] = useState<StorageMode>('local');

  const [projectUrl, setProjectUrl] = useState('');
  const [bucket, setBucket] = useState('');
  const [folderPrefix, setFolderPrefix] = useState('lectures');
  const [apiKey, setApiKey] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [showKey, setShowKey] = useState(false);

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<SupabaseTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNotice(null);
    setTestResult(null);
    setShowKey(false);
    setApiKey('');

    api
      .getStorageSettings()
      .then((res) => {
        setSaved(res.settings);
        setMode(res.settings.mode);
        if (res.settings.supabase) {
          setProjectUrl(res.settings.supabase.projectUrl);
          setBucket(res.settings.supabase.bucket);
          setFolderPrefix(res.settings.supabase.folderPrefix);
          setIsPublic(res.settings.supabase.isPublic);
        }
      })
      .catch(() => {});
  }, [open]);

  const hasSavedSupabaseKey = Boolean(saved?.supabase?.keyPreview);
  const canTestSupabase =
    Boolean(projectUrl.trim()) &&
    Boolean(bucket.trim()) &&
    (apiKey.trim().length >= 12 || hasSavedSupabaseKey) &&
    !testing;

  const canSave =
    !saving &&
    (mode !== 'supabase' ||
      (Boolean(projectUrl.trim()) &&
        Boolean(bucket.trim()) &&
        (apiKey.trim().length >= 12 || hasSavedSupabaseKey)));

  const handleTest = async () => {
    setError(null);
    setNotice(null);
    setTestResult(null);
    setTesting(true);
    try {
      const res = await api.testSupabaseStorage({
        projectUrl: projectUrl.trim(),
        bucket: bucket.trim(),
        folderPrefix: folderPrefix.trim(),
        isPublic,
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      });
      setTestResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Supabase Storage connection test failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await api.saveStorageSettings({
        mode,
        ...(mode === 'supabase'
          ? {
              supabase: {
                projectUrl: projectUrl.trim(),
                bucket: bucket.trim(),
                folderPrefix: folderPrefix.trim(),
                isPublic,
                ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
              },
            }
          : {}),
      });
      setSaved(res.settings);
      setApiKey('');
      setNotice(
        mode === 'supabase'
          ? `Connected and saved! Future PDF exports will upload to "${res.settings.supabase?.bucket}".`
          : mode === 'database'
            ? 'Saved! Future PDF exports will be stored in MongoDB.'
            : 'Saved! Future PDF exports will be stored on the local server.'
      );
      onChanged?.(res.settings.mode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save storage settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await api.deleteStorageSettings();
      setSaved(res.settings);
      setMode('local');
      setProjectUrl('');
      setBucket('');
      setFolderPrefix('lectures');
      setApiKey('');
      setIsPublic(false);
      setTestResult(null);
      setNotice('Supabase credentials removed. Storage reset to Local Server.');
      onChanged?.('local');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear storage settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="byos-modal-title"
        >
          <motion.div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-start justify-between border-b border-border px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 id="byos-modal-title" className="text-[17px] font-semibold tracking-tight">
                    PDF Storage Settings
                  </h2>
                  {saved && (
                    <Badge tone={saved.mode === 'supabase' ? 'success' : saved.mode === 'database' ? 'info' : 'neutral'}>
                      {saved.mode === 'supabase' ? 'Supabase' : saved.mode === 'database' ? 'Database' : 'Local'}
                    </Badge>
                  )}
                </div>
                <p className="mt-1 text-[13px] text-muted">
                  Choose where generated PDF notes are stored — local server, MongoDB, or your own Supabase bucket.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close storage settings"
                className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* Storage backend selector */}
              <div className="grid gap-2.5 sm:grid-cols-3">
                {STORAGE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = mode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setMode(opt.id);
                        setError(null);
                        setNotice(null);
                        setTestResult(null);
                      }}
                      className={cn(
                        'flex flex-col items-start rounded-xl border p-3.5 text-left transition-all',
                        active
                          ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                          : 'border-border bg-surface hover:bg-surface-2/60'
                      )}
                    >
                      <span
                        className={cn(
                          'grid size-8 place-items-center rounded-lg',
                          active ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted'
                        )}
                      >
                        <Icon className="size-4" />
                      </span>
                      <span className="mt-2.5 text-[13.5px] font-medium text-foreground">{opt.label}</span>
                      <span className="mt-1 text-[11.5px] leading-snug text-muted">{opt.desc}</span>
                    </button>
                  );
                })}
              </div>

              {mode === 'database' && (
                <div className="rounded-xl border border-border bg-surface-2/50 p-3.5 text-[12.5px] leading-relaxed text-muted">
                  PDF binaries (~150–300 KB each) are stored directly in MongoDB under your account. Great for Render free-tier deployments where the local disk resets on redeploy.
                </div>
              )}

              {mode === 'local' && (
                <div className="rounded-xl border border-border bg-surface-2/50 p-3.5 text-[12.5px] leading-relaxed text-muted">
                  PDFs are saved to the backend <code className="font-mono">exports/</code> folder with SHA-256 deduplication. Fast and zero-config for local usage.
                </div>
              )}

              {/* Supabase BYOS form */}
              {mode === 'supabase' && (
                <div className="space-y-4 rounded-xl border border-border bg-surface-2/30 p-4">
                  <div className="flex items-start gap-2.5 rounded-lg border border-highlight/40 bg-highlight/20 px-3 py-2.5 text-[12px] leading-relaxed text-highlight-ink dark:bg-highlight/10 dark:text-highlight">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    <span>
                      Your Supabase API key is encrypted with AES-256-GCM on the server at your own risk. We recommend using a bucket-scoped policy or dedicated Supabase project.
                    </span>
                  </div>

                  <Field
                    label="Supabase Project URL"
                    htmlFor="byos-url"
                    hint="Example: https://abcdefghijk.supabase.co"
                  >
                    <Input
                      id="byos-url"
                      value={projectUrl}
                      onChange={(e) => setProjectUrl(e.target.value)}
                      placeholder="https://your-project.supabase.co"
                      autoComplete="off"
                    />
                  </Field>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Bucket name" htmlFor="byos-bucket" hint="Must already exist in Supabase">
                      <Input
                        id="byos-bucket"
                        value={bucket}
                        onChange={(e) => setBucket(e.target.value)}
                        placeholder="drew-pdfs"
                        autoComplete="off"
                      />
                    </Field>
                    <Field label="Folder prefix (optional)" htmlFor="byos-prefix" hint="e.g. lectures">
                      <Input
                        id="byos-prefix"
                        value={folderPrefix}
                        onChange={(e) => setFolderPrefix(e.target.value)}
                        placeholder="lectures"
                        autoComplete="off"
                      />
                    </Field>
                  </div>

                  <Field
                    label="Supabase API / Service Role Key"
                    htmlFor="byos-key"
                    hint={
                      hasSavedSupabaseKey
                        ? `Saved key: ${saved?.supabase?.keyPreview} (leave blank to keep)`
                        : 'Needs Storage upload/read access for this bucket'
                    }
                  >
                    <div className="relative">
                      <Input
                        id="byos-key"
                        type={showKey ? 'text' : 'password'}
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder={hasSavedSupabaseKey ? 'Leave blank to keep existing key' : 'eyJhbGciOi... or sb_secret_...'}
                        className="pr-10"
                        autoComplete="off"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((s) => !s)}
                        aria-label={showKey ? 'Hide key' : 'Show key'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-foreground"
                      >
                        {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                  </Field>

                  <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-foreground">
                    <input
                      type="checkbox"
                      checked={isPublic}
                      onChange={(e) => setIsPublic(e.target.checked)}
                      className="size-4 rounded border-border accent-primary"
                    />
                    <span>Public bucket (generate direct public PDF URLs)</span>
                  </label>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => void handleTest()}
                      disabled={!canTestSupabase}
                    >
                      {testing ? <Loader2 className="size-4 animate-spin" /> : <Cloud className="size-4" />}
                      Test connection
                    </Button>
                    {testResult?.ok && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success">
                        <CheckCircle2 className="size-3.5" />
                        Verified ({testResult.latency_ms} ms)
                      </span>
                    )}
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-[12.5px] text-danger">
                  {error}
                </div>
              )}
              {notice && (
                <div className="rounded-xl border border-success/30 bg-success/10 px-3.5 py-2.5 text-[12.5px] text-success">
                  {notice}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-border bg-surface-2/30 px-6 py-3.5">
              <div>
                {saved?.supabase && (
                  <button
                    type="button"
                    onClick={() => void handleReset()}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-danger hover:underline disabled:opacity-50"
                  >
                    <Trash2 className="size-3.5" />
                    Remove Supabase
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" variant="secondary" onClick={onClose}>
                  Close
                </Button>
                <Button type="button" onClick={() => void handleSave()} disabled={!canSave}>
                  {saving && <Loader2 className="size-4 animate-spin" />}
                  Save storage
                </Button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
