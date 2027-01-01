import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Loader2,
  Server,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, getLocalByok, setLocalByok } from '../../api';
import { cn } from '../../lib/utils';
import type {
  ByokProviderId,
  ByokProviderPreset,
  ByokTestResult,
  LocalByokConfig,
  PublicByokSettings,
} from '../../types';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Field, Input } from '../ui/input';

type StorageMode = 'local' | 'server';

interface ByokSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
}

export function ByokSettingsModal({ open, onClose, onChanged }: ByokSettingsModalProps) {
  const [providers, setProviders] = useState<ByokProviderPreset[]>([]);
  const [serverSettings, setServerSettings] = useState<PublicByokSettings | null>(null);
  const [localConfig, setLocalConfig] = useState<LocalByokConfig | null>(null);

  const [storageMode, setStorageMode] = useState<StorageMode>('local');
  const [provider, setProvider] = useState<ByokProviderId>('openrouter');
  const [selectedModel, setSelectedModel] = useState<string>('openrouter/free');
  const [customModel, setCustomModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);

  const [testing, setTesting] = useState(false);
  const [testingSaved, setTestingSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<ByokTestResult | null>(null);
  const [verifiedCustomSig, setVerifiedCustomSig] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const currentPreset = providers.find((p) => p.id === provider);
  const isCustom = selectedModel === '__custom__';
  const effectiveModel = isCustom ? customModel.trim() : selectedModel;
  const customSignature = `${provider}::${effectiveModel}::${apiKey.trim()}`;
  const isCustomVerified =
    !isCustom || (verifiedCustomSig !== null && verifiedCustomSig === customSignature);
  const canSave =
    Boolean(effectiveModel) &&
    apiKey.trim().length >= 8 &&
    isCustomVerified &&
    !saving;

  // Close cleanly on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Hydrate provider catalog + existing browser/server keys on open
  useEffect(() => {
    if (!open) return;
    setError(null);
    setNotice(null);
    setTestResult(null);
    setShowKey(false);

    const local = getLocalByok();
    setLocalConfig(local);

    api
      .byokProviders()
      .then((res) => {
        setProviders(res.providers);
        if (local) {
          setStorageMode('local');
          setProvider(local.provider);
          const preset = res.providers.find((p) => p.id === local.provider);
          const exists = preset?.models.some((m) => m.id === local.model);
          if (exists) {
            setSelectedModel(local.model);
            setCustomModel('');
          } else {
            setSelectedModel('__custom__');
            setCustomModel(local.model);
          }
          setApiKey(local.apiKey);
        }
      })
      .catch(() => {});

    api
      .getByokSettings()
      .then((res) => {
        setServerSettings(res.settings);
        if (!local && res.settings) {
          setStorageMode('server');
          setProvider(res.settings.provider);
          if (res.settings.isCustomModel) {
            setSelectedModel('__custom__');
            setCustomModel(res.settings.model);
          } else {
            setSelectedModel(res.settings.model);
            setCustomModel('');
          }
        }
      })
      .catch(() => {});
  }, [open]);

  const resetTest = () => {
    setTestResult(null);
    setVerifiedCustomSig(null);
    setError(null);
    setNotice(null);
  };

  const handleProviderChange = (next: ByokProviderId) => {
    setProvider(next);
    resetTest();
    const preset = providers.find((p) => p.id === next);
    setSelectedModel(preset?.models[0]?.id ?? '__custom__');
    setCustomModel('');
  };

  const handleTest = async () => {
    if (!effectiveModel) {
      setError('Enter a model ID to test.');
      return;
    }
    setError(null);
    setNotice(null);
    setTestResult(null);
    setTesting(true);
    try {
      const res = await api.testByok({
        provider,
        model: effectiveModel,
        apiKey: apiKey.trim() || undefined,
      });
      setTestResult(res);
      if (res.ok && isCustom) setVerifiedCustomSig(customSignature);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection test failed.';
      setTestResult({ ok: false, provider, model: effectiveModel, latency_ms: 0, error: msg });
      setVerifiedCustomSig(null);
    } finally {
      setTesting(false);
    }
  };

  const handleTestSavedServerKey = async () => {
    if (!serverSettings) return;
    setError(null);
    setNotice(null);
    setTestResult(null);
    setTestingSaved(true);
    try {
      const res = await api.testByok({
        provider: serverSettings.provider,
        model: serverSettings.model,
      });
      setTestResult(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Saved key test failed.';
      setTestResult({
        ok: false,
        provider: serverSettings.provider,
        model: serverSettings.model,
        latency_ms: 0,
        error: msg,
      });
    } finally {
      setTestingSaved(false);
    }
  };

  const handleSave = async () => {
    setError(null);
    setNotice(null);

    if (!effectiveModel) {
      setError('Select a model or enter a custom model ID.');
      return;
    }
    if (apiKey.trim().length < 8) {
      setError('Enter a valid API key (at least 8 characters).');
      return;
    }
    if (isCustom && !isCustomVerified) {
      setError('Test the custom model first so we can confirm it responds before saving.');
      return;
    }

    setSaving(true);
    try {
      if (storageMode === 'local') {
        const cfg: LocalByokConfig = {
          provider,
          model: effectiveModel,
          isCustomModel: isCustom,
          apiKey: apiKey.trim(),
          updated_at: new Date().toISOString(),
        };
        setLocalByok(cfg);
        setLocalConfig(cfg);
        setNotice('Saved in this browser. Only sent when running or resuming notes.');
      } else {
        const res = await api.saveByokSettings({
          provider,
          model: effectiveModel,
          apiKey: apiKey.trim(),
        });
        setServerSettings(res.settings);
        setApiKey('');
        setNotice('Encrypted with AES-256-GCM and saved to your account.');
      }
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save API key.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLocal = () => {
    setLocalByok(null);
    setLocalConfig(null);
    setApiKey('');
    resetTest();
    setNotice('Removed browser-saved key.');
    onChanged?.();
  };

  const handleDeleteServer = async () => {
    setSaving(true);
    try {
      await api.deleteByokSettings();
      setServerSettings(null);
      resetTest();
      setNotice('Deleted server-saved key.');
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete server key.');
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
          aria-labelledby="byok-title"
        >
          <motion.div
            className="fixed inset-0 bg-black/45 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.4)] sm:p-6"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 place-items-center rounded-lg bg-surface-2">
                  <KeyRound className="size-4" />
                </span>
                <div>
                  <h2 id="byok-title" className="text-[15.5px] font-semibold tracking-tight">
                    AI API Key
                  </h2>
                  <p className="text-xs text-muted">
                    Bring your own OpenRouter, Gemini, or ChatGPT key
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings"
                className="grid size-8 place-items-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Saved keys status ledger (clarifies priority order) */}
            {(localConfig || serverSettings) && (
              <div className="mt-4 divide-y divide-border overflow-hidden rounded-xl border border-border bg-background">
                {localConfig && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <Badge tone="success">In use</Badge>
                      <span className="truncate font-mono text-[11.5px] text-foreground">
                        {localConfig.provider} · {localConfig.model}
                      </span>
                      <span className="shrink-0 text-muted">browser</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleDeleteLocal}
                      className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-danger transition-colors hover:bg-danger/10"
                    >
                      <Trash2 className="size-3" /> Clear
                    </button>
                  </div>
                )}
                {serverSettings && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <Badge tone={localConfig ? 'outline' : 'success'}>
                        {localConfig ? 'Fallback' : 'In use'}
                      </Badge>
                      <span className="truncate font-mono text-[11.5px] text-foreground">
                        {serverSettings.provider} · {serverSettings.model}
                      </span>
                      <span className="hidden shrink-0 font-mono text-[11px] text-muted sm:inline">
                        {serverSettings.keyPreview}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleTestSavedServerKey()}
                        disabled={testingSaved}
                        className="rounded px-1.5 py-0.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-50"
                      >
                        {testingSaved ? 'Testing…' : 'Test'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteServer()}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-danger transition-colors hover:bg-danger/10"
                      >
                        <Trash2 className="size-3" /> Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Segmented storage mode */}
            <div className="mt-4">
              <div className="mb-1.5 text-[12px] font-medium text-muted">Storage location</div>
              <div
                className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1"
                role="radiogroup"
                aria-label="Key storage location"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={storageMode === 'local'}
                  onClick={() => setStorageMode('local')}
                  className={cn(
                    'flex items-center justify-center gap-1.5 rounded-lg py-2 text-[12.5px] font-medium transition-colors',
                    storageMode === 'local'
                      ? 'bg-surface text-foreground shadow-sm'
                      : 'text-muted hover:text-foreground'
                  )}
                >
                  <HardDrive className="size-3.5" />
                  Browser only
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={storageMode === 'server'}
                  onClick={() => setStorageMode('server')}
                  className={cn(
                    'flex items-center justify-center gap-1.5 rounded-lg py-2 text-[12.5px] font-medium transition-colors',
                    storageMode === 'server'
                      ? 'bg-surface text-foreground shadow-sm'
                      : 'text-muted hover:text-foreground'
                  )}
                >
                  <Server className="size-3.5" />
                  Server (encrypted)
                </button>
              </div>
              <p className="mt-2 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-muted">
                <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                <span>
                  <strong className="font-medium text-foreground">Use at your own risk:</strong>{' '}
                  {storageMode === 'local'
                    ? 'Stored in localStorage on this device only. Avoid saving keys on shared computers.'
                    : 'Encrypted with AES-256-GCM in MongoDB. Use a revocable, spending-capped key.'}
                </span>
              </p>
            </div>

            {/* Segmented provider selector */}
            <div className="mt-4">
              <div className="mb-1.5 text-[12px] font-medium text-muted">Provider</div>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
                {providers.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleProviderChange(p.id)}
                    className={cn(
                      'rounded-lg px-2 py-1.5 text-[12.5px] font-medium transition-colors',
                      provider === p.id
                        ? 'bg-surface text-foreground shadow-sm'
                        : 'text-muted hover:text-foreground'
                    )}
                  >
                    {p.id === 'openai' ? 'ChatGPT' : p.id === 'gemini' ? 'Gemini' : 'OpenRouter'}
                  </button>
                ))}
              </div>
            </div>

            {/* Model + API Key inputs */}
            <div className="mt-4 space-y-3">
              <Field label="Model" htmlFor="byok-model">
                <select
                  id="byok-model"
                  value={selectedModel}
                  onChange={(e) => {
                    setSelectedModel(e.target.value);
                    resetTest();
                  }}
                  className="h-10 w-full rounded-xl border border-border bg-background px-3 text-[13.5px] outline-none transition-colors focus:border-ring"
                >
                  {currentPreset?.models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}{m.note ? ` · ${m.note}` : ''}
                    </option>
                  ))}
                  <option value="__custom__">Custom model ID (test required)…</option>
                </select>
              </Field>

              {isCustom && (
                <Field
                  label="Custom model ID"
                  hint={
                    isCustomVerified ? (
                      <span className="text-success">Verified</span>
                    ) : (
                      <span>Test required before saving</span>
                    )
                  }
                  htmlFor="byok-custom-model"
                >
                  <Input
                    id="byok-custom-model"
                    value={customModel}
                    onChange={(e) => {
                      setCustomModel(e.target.value);
                      resetTest();
                    }}
                    placeholder={
                      provider === 'openrouter'
                        ? 'meta-llama/llama-3.3-70b-instruct:free'
                        : provider === 'gemini'
                          ? 'gemini-2.5-flash-lite'
                          : 'gpt-4.1'
                    }
                  />
                </Field>
              )}

              <Field
                label="API key"
                hint={
                  currentPreset ? (
                    <a
                      href={currentPreset.docsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground"
                    >
                      Get {currentPreset.name} key <ExternalLink className="size-3" />
                    </a>
                  ) : undefined
                }
                htmlFor="byok-key"
              >
                <div className="relative">
                  <Input
                    id="byok-key"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    value={apiKey}
                    onChange={(e) => {
                      setApiKey(e.target.value);
                      resetTest();
                    }}
                    placeholder={currentPreset?.keyPrefixHint || 'Enter API key…'}
                    className="pr-10 font-mono text-[13px]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                    className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
                  >
                    {showKey ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  </button>
                </div>
              </Field>
            </div>

            {/* Inline Feedback */}
            <div aria-live="polite">
              {error && <p className="mt-3 text-xs text-danger">{error}</p>}
              {notice && <p className="mt-3 text-xs text-success">{notice}</p>}
              {testResult && (
                <div
                  className={cn(
                    'mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs',
                    testResult.ok
                      ? 'border-success/30 bg-success/10 text-success'
                      : 'border-danger/30 bg-danger/10 text-danger'
                  )}
                >
                  {testResult.ok ? (
                    <>
                      <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />
                      <span>
                        Verified <code className="font-mono">{testResult.model}</code> in{' '}
                        <span className="tabular-nums">{testResult.latency_ms}ms</span>.
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      <span>{testResult.error}</span>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Footer actions */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleTest()}
                disabled={testing || !effectiveModel}
              >
                {testing && <Loader2 className="size-3.5 animate-spin" />}
                {testing ? 'Testing…' : 'Test model'}
              </Button>

              <div className="flex items-center gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                  Close
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleSave()}
                  disabled={!canSave}
                  title={
                    isCustom && !isCustomVerified
                      ? 'Run Test model first to verify this custom model'
                      : undefined
                  }
                >
                  {saving && <Loader2 className="size-3.5 animate-spin" />}
                  {isCustom && !isCustomVerified
                    ? 'Test to save'
                    : storageMode === 'local'
                      ? 'Save in browser'
                      : 'Save on server'}
                </Button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
