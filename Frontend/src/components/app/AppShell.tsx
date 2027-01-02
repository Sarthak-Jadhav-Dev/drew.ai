import { AnimatePresence, motion } from 'motion/react';
import { Cloud, Database, FileText, HardDrive, House, KeyRound, LogOut, Menu, PanelLeftClose, Plus, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { api, getLocalByok } from '../../api';
import { useAuth } from '../../lib/auth';
import { cn } from '../../lib/utils';
import type { HealthResponse, LectureSummary, PipelineJobSummary, StorageMode } from '../../types';
import { LogoMark } from '../ui/logo';
import { ThemeToggle } from '../ui/theme-toggle';
import { ByokSettingsModal } from './ByokSettingsModal';
import { ByosSettingsModal } from './ByosSettingsModal';

export interface ShellContext {
  lectures: LectureSummary[];
  jobs: PipelineJobSummary[];
  lecturesLoading: boolean;
  refreshLectures: () => Promise<void>;
  health: HealthResponse | null;
}

export function useShell() {
  return useOutletContext<ShellContext>();
}

const COLLAPSE_KEY = 'drew_sidebar_collapsed';

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [lectures, setLectures] = useState<LectureSummary[]>([]);
  const [jobs, setJobs] = useState<PipelineJobSummary[]>([]);
  const [lecturesLoading, setLecturesLoading] = useState(true);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [byokOpen, setByokOpen] = useState(false);
  const [hasActiveByok, setHasActiveByok] = useState(false);
  const [byosOpen, setByosOpen] = useState(false);
  const [storageMode, setStorageMode] = useState<StorageMode>('local');

  const refreshStorageBadge = useCallback(async () => {
    try {
      const res = await api.getStorageSettings();
      setStorageMode(res.settings.mode);
    } catch {
      setStorageMode('local');
    }
  }, []);

  const refreshByokBadge = useCallback(async () => {
    const local = getLocalByok();
    if (local) {
      setHasActiveByok(true);
      return;
    }
    try {
      const res = await api.getByokSettings();
      setHasActiveByok(res.has_server_key);
    } catch {
      setHasActiveByok(false);
    }
  }, []);

  const refreshLectures = useCallback(async () => {
    try {
      const [lecRes, jobRes] = await Promise.all([
        api.listLectures(),
        api.listJobs().catch(() => ({ jobs: [] as PipelineJobSummary[] })),
      ]);
      setLectures(lecRes.lectures);
      setJobs(jobRes.jobs);
    } catch {
      // keep whatever we had; the page shows its own errors
    } finally {
      setLecturesLoading(false);
    }
  }, []);

  const activeJobs = jobs.filter((j) => j.status !== 'completed');

  useEffect(() => {
    void refreshLectures();
    void refreshByokBadge();
    void refreshStorageBadge();
    api.health().then(setHealth).catch(() => setHealth(null));
  }, [refreshLectures, refreshByokBadge, refreshStorageBadge]);

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  // Close the mobile drawer whenever the route changes, and on Escape.
  useEffect(() => setMobileOpen(false), [location.pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMobileOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  const toggleSidebar = () => {
    if (window.matchMedia('(min-width: 1024px)').matches) setCollapsed((c) => !c);
    else setMobileOpen((o) => !o);
  };

  const sidebar = (isMobile: boolean) => {
    const compact = collapsed && !isMobile;
    return (
      <div className="flex h-full flex-col">
        <div className={cn('flex h-16 items-center gap-2.5 px-4', compact && 'justify-center px-0')}>
          <LogoMark />
          {!compact && (
            <span className="text-[16px] font-semibold tracking-tight">
              drew<span className="text-muted">.ai</span>
            </span>
          )}
          {isMobile && (
            <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close menu" className="ml-auto grid size-9 place-items-center rounded-full hover:bg-surface-2">
              <X className="size-5" />
            </button>
          )}
        </div>

        <div className={cn('px-3', compact && 'px-2')}>
          <NavLink
            to="/new"
            title="New lecture"
            className={cn(
              'flex h-10 items-center gap-2 rounded-xl bg-primary px-3 text-sm font-medium text-primary-foreground transition hover:opacity-90',
              compact && 'justify-center px-0'
            )}
          >
            <Plus className="size-4" />
            {!compact && 'New lecture'}
          </NavLink>
        </div>

        <nav className={cn('mt-4 space-y-0.5 px-3', compact && 'px-2')} aria-label="Main">
          <SideLink to="/home" icon={House} label="Home" compact={compact} />
        </nav>

        {!compact && (
          <div className="mt-6 min-h-0 flex-1 overflow-y-auto px-3">
            <div className="mb-2 px-3 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Recent lectures</div>
            {lecturesLoading ? (
              <div className="space-y-2 px-3">
                <div className="skeleton h-4 rounded" />
                <div className="skeleton h-4 w-2/3 rounded" />
              </div>
            ) : lectures.length === 0 && activeJobs.length === 0 ? (
              <p className="px-3 text-[13px] text-muted">Nothing here yet. Paste a link to start.</p>
            ) : (
              <ul className="space-y-0.5">
                {activeJobs.slice(0, 6).map((j) => (
                  <li key={j.job_id}>
                    <NavLink
                      to="/home"
                      title={`${j.title} — ${j.status} (${j.last_committed_page}/${j.total_pages || '?'} pages)`}
                      className="flex items-center gap-2 truncate rounded-lg px-3 py-2 text-[13.5px] text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
                    >
                      <span
                        className={cn(
                          'size-2 shrink-0 rounded-full',
                          j.status === 'running' && 'animate-pulse bg-ring',
                          j.status === 'paused' && 'bg-highlight-ink dark:bg-highlight',
                          j.status === 'failed' && 'bg-danger',
                          j.status === 'queued' && 'bg-muted'
                        )}
                      />
                      <span className="truncate">{j.title}</span>
                      <span className="ml-auto shrink-0 font-mono text-[10px] uppercase text-muted">
                        {j.status === 'running'
                          ? j.total_pages > 0
                            ? `${j.last_committed_page}/${j.total_pages}`
                            : '…'
                          : j.status}
                      </span>
                    </NavLink>
                  </li>
                ))}
                {lectures.slice(0, 12).map((l) => (
                  <li key={l.id}>
                    <NavLink
                      to={`/lectures/${l.id}`}
                      className={({ isActive }) =>
                        cn('flex items-center gap-2 truncate rounded-lg px-3 py-2 text-[13.5px] transition-colors', isActive ? 'bg-surface-2 font-medium text-foreground' : 'text-muted hover:bg-surface-2 hover:text-foreground')
                      }
                    >
                      <FileText className="size-3.5 shrink-0" />
                      <span className="truncate">{l.title}</span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {compact && <div className="flex-1" />}

        <div className={cn('border-t border-border p-3', compact && 'px-2')}>
          <div className={cn('flex items-center gap-2.5 rounded-xl p-2', compact && 'flex-col p-0')}>
            <div className="grid size-8 shrink-0 place-items-center rounded-full bg-highlight text-[13px] font-semibold text-highlight-ink" title={user?.email}>
              {user?.name?.[0]?.toUpperCase() ?? '?'}
            </div>
            {!compact && (
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-medium">{user?.name}</div>
                <div className="truncate text-xs text-muted">{user?.email}</div>
              </div>
            )}
            <ThemeToggle className="size-8" />
            <button type="button" onClick={() => void handleLogout()} aria-label="Log out" title="Log out" className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-danger">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 border-r border-border bg-surface transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:block',
          collapsed ? 'w-[68px]' : 'w-[264px]'
        )}
      >
        {sidebar(false)}
      </aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
            />
            <motion.aside
              className="fixed inset-y-0 left-0 z-50 w-[280px] border-r border-border bg-surface shadow-2xl lg:hidden"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', bounce: 0, duration: 0.35 }}
              role="dialog"
              aria-modal="true"
              aria-label="Navigation"
            >
              {sidebar(true)}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur-xl sm:px-6">
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Toggle sidebar"
            aria-expanded={mobileOpen || !collapsed}
            className="grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <Menu className="size-5 lg:hidden" />
            <PanelLeftClose className={cn('hidden size-[18px] transition-transform lg:block', collapsed && 'rotate-180')} />
          </button>
          <div className="h-5 w-px bg-border" />
          <Breadcrumb lectures={lectures} />
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setByosOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-2"
              title="Configure PDF storage (Local, Database, or Supabase)"
            >
              {storageMode === 'supabase' ? (
                <Cloud className="size-3.5 text-success" />
              ) : storageMode === 'database' ? (
                <Database className="size-3.5 text-ring" />
              ) : (
                <HardDrive className="size-3.5 text-muted" />
              )}
              <span className="hidden sm:inline">
                {storageMode === 'supabase' ? 'Supabase' : storageMode === 'database' ? 'Database' : 'Storage'}
              </span>
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  storageMode === 'supabase' ? 'bg-success' : storageMode === 'database' ? 'bg-ring' : 'bg-muted/50'
                )}
              />
            </button>
            <button
              type="button"
              onClick={() => setByokOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-2"
              title="Configure your own AI API key"
            >
              <KeyRound className="size-3.5 text-muted" />
              <span className="hidden sm:inline">API Key</span>
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  hasActiveByok ? 'bg-success' : 'bg-muted/50'
                )}
              />
            </button>
            <span className="hidden items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-muted sm:inline-flex">
              <span className={cn('size-1.5 rounded-full', health?.ok ? 'bg-success' : 'bg-danger')} />
              {health?.ok ? '' : 'Service offline'}
            </span>
          </div>
        </header>

        <main className="flex-1">
          <Outlet context={{ lectures, jobs, lecturesLoading, refreshLectures, health } satisfies ShellContext} />
        </main>

        <ByokSettingsModal
          open={byokOpen}
          onClose={() => setByokOpen(false)}
          onChanged={() => void refreshByokBadge()}
        />
        <ByosSettingsModal
          open={byosOpen}
          onClose={() => setByosOpen(false)}
          onChanged={(nextMode) => setStorageMode(nextMode)}
        />
      </div>
    </div>
  );
}

function SideLink({ to, icon: Icon, label, compact, end }: { to: string; icon: typeof House; label: string; compact: boolean; end?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end}
      title={compact ? label : undefined}
      className={({ isActive }) =>
        cn(
          'flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors',
          compact && 'justify-center px-0',
          isActive ? 'bg-surface-2 font-medium text-foreground' : 'text-muted hover:bg-surface-2 hover:text-foreground'
        )
      }
    >
      <Icon className="size-[18px] shrink-0" />
      {!compact && label}
    </NavLink>
  );
}

function Breadcrumb({ lectures }: { lectures: LectureSummary[] }) {
  const { pathname } = useLocation();
  let label = 'Home';
  if (pathname.startsWith('/new')) label = 'New lecture';
  if (pathname.startsWith('/lectures/')) {
    const id = pathname.split('/')[2];
    label = lectures.find((l) => l.id === id)?.title ?? 'Lecture';
  }
  return <div className="truncate text-sm font-medium">{label}</div>;
}
