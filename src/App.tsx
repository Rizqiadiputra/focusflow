import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  LayoutDashboard, Timer, ListChecks, FolderKanban, CalendarDays, Inbox, BarChart3, PieChart, LayoutTemplate, NotebookPen, Settings as SettingsIcon,
  Search, Plus, Bell, Keyboard, Menu as MenuIcon, X, PictureInPicture2, CheckCircle2, AlertTriangle, Info, Cloud, HardDrive,
} from 'lucide-react';
import { useData, useSync } from './lib/store';
import { useTimer, toggle, remainingMs, MODE_LABEL } from './lib/timer';
import { addTask, clearNotifications, markAllRead, PRIORITIES, setCurrentTask } from './lib/actions';
import { onConfirm, onToasts, dismissToast, pushNotification, type ConfirmReq, type Toast } from './lib/services';
import { addDays, fmtCountdown, todayKey } from './lib/time';
import { Field, Modal, cx } from './ui/kit';
import { TimerPanel, guardedSwitch, useNow } from './ui/TimerPanel';
import Dashboard from './pages/Dashboard';
import PomodoroPage from './pages/Pomodoro';
import TasksPage, { InboxPage } from './pages/Tasks';
import ProjectsPage from './pages/Projects';
import PlannerPage from './pages/Planner';
import ReportsPage from './pages/Reports';
import AnalyticsPage from './pages/Analytics';
import TemplatesPage from './pages/Templates';
import ReviewPage from './pages/Review';
import SettingsPage from './pages/Settings';
import { elapsedMs } from './lib/timer';
import type { Priority } from './types';

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'pomodoro', label: 'Pomodoro', icon: Timer },
  { id: 'tasks', label: 'My Tasks', icon: ListChecks },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'planner', label: 'Daily Planner', icon: CalendarDays },
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'analytics', label: 'Analytics', icon: PieChart },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  { id: 'review', label: 'Daily Review', icon: NotebookPen },
  { id: 'prefs', label: 'Settings', icon: SettingsIcon },
] as const;
type Route = (typeof NAV)[number]['id'];
const ROUTES = NAV.map((n) => n.id) as string[];

const readHash = (): Route => {
  const h = location.hash.replace('#', '');
  return (ROUTES.includes(h) ? h : 'pomodoro') as Route;
};

const isTyping = (el: EventTarget | null) => {
  const t = el as HTMLElement | null;
  if (!t) return false;
  return t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName);
};

export default function App() {
  const [route, setRoute] = useState<Route>(readHash);
  const [prevRoute, setPrevRoute] = useState<Route>('pomodoro');
  const [capture, setCapture] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [mini, setMini] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [addSignal, setAddSignal] = useState(0);
  const d = useData();
  const t = useTimer();
  const s = d.settings;

  const go = useCallback((r: string) => {
    const next = (ROUTES.includes(r) ? r : 'dashboard') as Route;
    setRoute((cur) => { if (cur !== next) setPrevRoute(cur); return next; });
    if (location.hash !== '#' + next) history.replaceState(null, '', '#' + next);
    setDrawer(false);
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    const h = () => setRoute(readHash());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);

  // ───── theme ─────
  const running = t.status === 'running';
  const [sysDark, setSysDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const m = matchMedia('(prefers-color-scheme: dark)');
    const h = () => setSysDark(m.matches);
    m.addEventListener('change', h);
    return () => m.removeEventListener('change', h);
  }, []);
  const hostTheme = document.documentElement.getAttribute('data-theme');
  const dark = s.appearance === 'dark' || (s.appearance === 'system' && (hostTheme ? hostTheme === 'dark' : sysDark)) || (s.darkWhenRunning && running);
  const modeColor = s.colors[t.mode];
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.setProperty('--mode', modeColor);
  }, [dark, modeColor]);

  // ───── small window ─────
  const openMini = useCallback(async () => {
    const pipApi = (window as any).documentPictureInPicture;
    if (pipApi?.requestWindow) {
      try {
        const win: Window = await pipApi.requestWindow({ width: 320, height: 300 });
        [...document.styleSheets].forEach((sh) => {
          try { const st = win.document.createElement('style'); st.textContent = [...sh.cssRules].map((r) => r.cssText).join('\n'); win.document.head.appendChild(st); } catch { /* cross-origin sheet */ }
        });
        win.document.documentElement.style.setProperty('--mode', modeColor);
        win.document.body.style.margin = '0';
        const host = win.document.createElement('div');
        host.style.padding = '8px';
        win.document.body.appendChild(host);
        const root: Root = createRoot(host);
        root.render(<TimerPanel variant="mini" />);
        win.addEventListener('pagehide', () => root.unmount());
        return;
      } catch { /* fall through */ }
    }
    if (window.top === window) {
      const w = window.open(location.href.split('#')[0] + '#mini', 'focusflow-mini', 'width=340,height=330');
      if (w) return;
    }
    setMini(true);
  }, [modeColor]);

  // ───── global keyboard shortcuts ─────
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); setCapture((v) => !v); return; }
      if ((mod || e.altKey) && e.key.toLowerCase() === 'w' && !isTyping(e.target)) { e.preventDefault(); openMini(); return; }
      if (mod || e.altKey || isTyping(e.target)) return;
      if (document.querySelector('[role="dialog"]')) return;
      switch (e.key) {
        case ' ': e.preventDefault(); toggle(); break;
        case '1': guardedSwitch('pomodoro', t.mode, t.status, elapsedMs(t)); break;
        case '2': guardedSwitch('short', t.mode, t.status, elapsedMs(t)); break;
        case '3': guardedSwitch('long', t.mode, t.status, elapsedMs(t)); break;
        case 't': case 'T': e.preventDefault(); go('pomodoro'); setAddSignal((n) => n + 1); break;
        case 'r': case 'R': go(route === 'reports' ? prevRoute : 'reports'); break;
        case 's': case 'S': go(route === 'prefs' ? prevRoute : 'prefs'); break;
        case '?': setShortcuts(true); break;
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [t, route, prevRoute, go, openMini]);

  // ───── deadline reminders (once per task per day) ─────
  useEffect(() => {
    const check = () => {
      const today = todayKey();
      const key = 'focusflow:deadline-notified:' + today;
      let seen: string[] = [];
      try { seen = JSON.parse(localStorage.getItem(key) || '[]'); } catch { /* */ }
      const due = d.tasks.filter((x) => x.status !== 'completed' && x.deadline && x.deadline <= addDays(today, 1) && !seen.includes(x.id));
      if (!due.length) return;
      for (const x of due.slice(0, 5)) pushNotification('deadline', x.deadline! < today ? 'Overdue task' : x.deadline === today ? 'Due today' : 'Due tomorrow', x.name, { toast: false });
      try { localStorage.setItem(key, JSON.stringify([...seen, ...due.map((x) => x.id)])); } catch { /* */ }
    };
    const id = window.setTimeout(check, 2500);
    return () => window.clearTimeout(id);
  }, [d.tasks.length]); // eslint-disable-line

  const tint = s.tintWhenRunning && running && route !== 'pomodoro';
  const pageEl = (() => {
    switch (route) {
      case 'dashboard': return <Dashboard go={go} />;
      case 'pomodoro': return <PomodoroPage addSignal={addSignal} />;
      case 'tasks': return <TasksPage />;
      case 'projects': return <ProjectsPage />;
      case 'planner': return <PlannerPage />;
      case 'inbox': return <InboxPage />;
      case 'reports': return <ReportsPage />;
      case 'analytics': return <AnalyticsPage />;
      case 'templates': return <TemplatesPage />;
      case 'review': return <ReviewPage />;
      case 'prefs': return <SettingsPage openMini={openMini} />;
    }
  })();
  const inboxCount = d.tasks.filter((x) => x.inInbox).length;

  return (
    <div className="min-h-full flex">
      {/* sidebar (desktop) */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-line dark:border-line-dark bg-surface dark:bg-surface-dark sticky top-0 h-screen">
        <Brand />
        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">
          {NAV.map((n) => <NavItem key={n.id} n={n} active={route === n.id} onClick={() => go(n.id)} badge={n.id === 'inbox' ? inboxCount : 0} />)}
        </nav>
        <SidebarTimer onOpen={() => go('pomodoro')} />
        <SyncBadge />
      </aside>

      {/* mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
          <aside className="absolute left-0 top-0 bottom-0 w-72 bg-surface dark:bg-surface-dark flex flex-col">
            <div className="flex items-center justify-between pr-3"><Brand /><button className="btn-icon" onClick={() => setDrawer(false)} aria-label="Close menu"><X size={18} /></button></div>
            <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">{NAV.map((n) => <NavItem key={n.id} n={n} active={route === n.id} onClick={() => go(n.id)} badge={n.id === 'inbox' ? inboxCount : 0} />)}</nav>
            <SyncBadge />
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className={cx('sticky top-0 z-30 h-14 flex items-center gap-2 px-3 md:px-6 border-b backdrop-blur', route === 'pomodoro' ? 'border-transparent text-white' : 'border-line dark:border-line-dark bg-canvas/85 dark:bg-canvas-dark/85')} style={route === 'pomodoro' ? { background: modeColor } : tint ? { borderBottomColor: modeColor, boxShadow: `inset 0 -2px 0 ${modeColor}` } : undefined}>
          <button className={cx('btn-icon lg:hidden', route === 'pomodoro' && 'text-white')} onClick={() => setDrawer(true)} aria-label="Open menu"><MenuIcon size={20} /></button>
          <div className="lg:hidden font-bold">FocusFlow</div>
          <GlobalSearch go={go} light={route === 'pomodoro'} />
          <div className="flex-1" />
          {running && route !== 'pomodoro' && <HeaderTimer onClick={() => go('pomodoro')} />}
          <button className={cx('btn-outline h-9 hidden sm:inline-flex', route === 'pomodoro' && 'bg-white/15 border-white/30 text-white hover:bg-white/25')} onClick={() => setCapture(true)}><Plus size={16} /> Quick capture <kbd className="text-[10px] opacity-60 ml-1">⌘K</kbd></button>
          <button className={cx('btn-icon sm:hidden', route === 'pomodoro' && 'text-white')} onClick={() => setCapture(true)} aria-label="Quick capture"><Plus size={20} /></button>
          <button className={cx('btn-icon hidden sm:inline-flex', route === 'pomodoro' && 'text-white hover:bg-white/15')} onClick={openMini} aria-label="Small window" title="Small window (Alt+W)"><PictureInPicture2 size={18} /></button>
          <button className={cx('btn-icon hidden sm:inline-flex', route === 'pomodoro' && 'text-white hover:bg-white/15')} onClick={() => setShortcuts(true)} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)"><Keyboard size={18} /></button>
          <NotificationBell light={route === 'pomodoro'} />
        </header>

        <main className="flex-1 p-4 md:p-8 pb-24 lg:pb-8 transition-colors" style={tint ? { background: `color-mix(in srgb, ${modeColor} 7%, transparent)` } : undefined}>
          {pageEl}
        </main>
      </div>

      {/* mobile bottom nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface/95 dark:bg-surface-dark/95 backdrop-blur border-t border-line dark:border-line-dark grid grid-cols-5" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {(['dashboard', 'pomodoro', 'tasks', 'planner', 'reports'] as Route[]).map((id) => {
          const n = NAV.find((x) => x.id === id)!;
          const I = n.icon;
          return <button key={id} onClick={() => go(id)} className={cx('h-14 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold', route === id ? 'text-[var(--mode)]' : 'muted')}><I size={20} />{n.label.replace('Daily ', '').replace('My ', '')}</button>;
        })}
      </nav>

      <QuickCapture open={capture} onClose={() => setCapture(false)} />
      <ShortcutsModal open={shortcuts} onClose={() => setShortcuts(false)} />
      {mini && <FloatingMini onClose={() => setMini(false)} />}
      <ConfirmHost />
      <Toasts />
    </div>
  );
}

function Brand() {
  return (
    <div className="px-5 h-16 flex items-center gap-2.5">
      <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white" style={{ background: 'var(--mode)' }}><CheckCircle2 size={18} /></div>
      <div>
        <div className="font-display text-xl font-extrabold leading-none">FocusFlow</div>
        <div className="text-[10px] faint mt-0.5">Plan. Focus. Execute. Improve.</div>
      </div>
    </div>
  );
}

function NavItem({ n, active, onClick, badge }: { n: (typeof NAV)[number]; active: boolean; onClick: () => void; badge: number }) {
  const I = n.icon;
  return (
    <button onClick={onClick} className={cx('w-full flex items-center gap-3 px-3 h-9 rounded-lg text-sm font-semibold transition', active ? 'bg-black/[.06] dark:bg-white/10 text-ink dark:text-white' : 'text-ink-soft dark:text-gray-400 hover:bg-black/[.04] dark:hover:bg-white/5')} aria-current={active ? 'page' : undefined}>
      <I size={17} style={active ? { color: 'var(--mode)' } : undefined} />
      <span className="flex-1 text-left">{n.label}</span>
      {badge > 0 && <span className="chip bg-[var(--mode)] text-white">{badge}</span>}
    </button>
  );
}

function SidebarTimer({ onOpen }: { onOpen: () => void }) {
  const t = useTimer();
  const d = useData();
  const now = useNow(500);
  const cur = d.tasks.find((x) => x.id === d.meta.currentTaskId);
  return (
    <button onClick={onOpen} className="mx-3 mb-2 rounded-xl text-white p-3 text-left" style={{ background: d.settings.colors[t.mode] }}>
      <div className="flex justify-between text-[11px] font-semibold opacity-90"><span>{MODE_LABEL[t.mode]}</span><span>{t.status === 'running' ? 'Running' : t.status === 'paused' ? 'Paused' : 'Ready'}</span></div>
      <div className="timer-digits text-3xl leading-tight">{fmtCountdown(remainingMs(t, now))}</div>
      <div className="text-xs truncate opacity-90">{cur?.name || 'No task selected'}</div>
    </button>
  );
}

function SyncBadge() {
  const s = useSync();
  const cloud = s.status === 'synced' || s.status === 'saving' || s.status === 'connecting';
  return (
    <div className="px-5 py-3 border-t border-line dark:border-line-dark text-[11px] faint flex items-center gap-1.5" title={s.detail}>
      {cloud ? <Cloud size={12} /> : <HardDrive size={12} />}
      {s.status === 'synced' ? 'Synced to your account' : s.status === 'saving' ? 'Saving…' : s.status === 'connecting' ? 'Connecting to cloud…' : s.status === 'error' ? 'Sync issue — saved on device' : 'Saved on this device'}
    </div>
  );
}

function HeaderTimer({ onClick }: { onClick: () => void }) {
  const t = useTimer();
  const now = useNow(500);
  return <button onClick={onClick} className="h-9 px-3 rounded-lg text-white text-sm font-bold tabular-nums" style={{ background: 'var(--mode)' }}>{MODE_LABEL[t.mode]} · {fmtCountdown(remainingMs(t, now))}</button>;
}

// ───── global search ─────
function GlobalSearch({ go, light }: { go: (r: string) => void; light: boolean }) {
  const d = useData();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const out: { kind: string; label: string; sub?: string; run: () => void }[] = [];
    d.tasks.filter((t) => t.name.toLowerCase().includes(s) || t.notes.toLowerCase().includes(s)).slice(0, 6).forEach((t) => out.push({ kind: t.inInbox ? 'Inbox' : 'Task', label: t.name, sub: t.status === 'completed' ? 'Completed' : t.plannedDate || '', run: () => { if (!t.inInbox) setCurrentTask(t.id); go(t.inInbox ? 'inbox' : 'tasks'); } }));
    d.projects.filter((p) => p.name.toLowerCase().includes(s)).slice(0, 4).forEach((p) => out.push({ kind: 'Project', label: p.name, run: () => go('projects') }));
    d.templates.filter((p) => p.name.toLowerCase().includes(s)).slice(0, 3).forEach((p) => out.push({ kind: 'Template', label: p.name, run: () => go('templates') }));
    const recNames = [...new Set(d.records.filter((r) => r.taskName.toLowerCase().includes(s)).map((r) => r.taskName))].slice(0, 3);
    recNames.forEach((n) => out.push({ kind: 'Focus record', label: n, sub: `${d.records.filter((r) => r.taskName === n).length} records`, run: () => go('reports') }));
    NAV.filter((n) => n.label.toLowerCase().includes(s)).forEach((n) => out.push({ kind: 'Page', label: n.label, run: () => go(n.id) }));
    return out;
  }, [q, d, go]);
  return (
    <div ref={ref} className="relative hidden md:block w-[340px]">
      <Search size={15} className={cx('absolute left-3 top-1/2 -translate-y-1/2', light ? 'text-white/70' : 'faint')} />
      <input
        className={cx('input h-9 pl-9', light && 'bg-white/15 text-white placeholder:text-white/70 focus:bg-white/25 focus:border-white/40')}
        placeholder="Search tasks, projects, records…" value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) { results[0].run(); setOpen(false); setQ(''); } if (e.key === 'Escape') { setOpen(false); (e.target as HTMLInputElement).blur(); } }}
        aria-label="Global search"
      />
      {open && q && (
        <div className="absolute top-11 left-0 right-0 card py-1 max-h-[60vh] overflow-y-auto text-ink dark:text-gray-100">
          {results.length ? results.map((r, i) => (
            <button key={i} className="w-full text-left px-3 py-2 hover:bg-black/5 dark:hover:bg-white/10 flex items-center gap-3" onClick={() => { r.run(); setOpen(false); setQ(''); }}>
              <span className="chip bg-gray-100 dark:bg-white/10 w-24 justify-center shrink-0">{r.kind}</span>
              <span className="flex-1 truncate text-sm font-semibold">{r.label}</span>
              {r.sub && <span className="text-xs faint">{r.sub}</span>}
            </button>
          )) : <div className="px-3 py-3 text-sm muted">No results for “{q}”.</div>}
        </div>
      )}
    </div>
  );
}

// ───── notification center ─────
function NotificationBell({ light }: { light: boolean }) {
  const d = useData();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const unread = d.notifications.filter((n) => !n.read).length;
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button className={cx('btn-icon relative', light && 'text-white hover:bg-white/15')} onClick={() => { setOpen((v) => !v); }} aria-label={`Notifications (${unread} unread)`}>
        <Bell size={18} />
        {unread > 0 && <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-4 text-center">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-11 w-[340px] max-w-[92vw] card text-ink dark:text-gray-100 z-40">
          <div className="flex items-center justify-between px-4 py-3 border-b border-line dark:border-line-dark">
            <b className="text-sm">Notifications</b>
            <div className="flex gap-2 text-xs font-semibold"><button className="muted hover:underline" onClick={markAllRead}>Mark all read</button><button className="muted hover:underline" onClick={clearNotifications}>Clear</button></div>
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            {d.notifications.length ? d.notifications.slice(0, 40).map((n) => (
              <div key={n.id} className={cx('px-4 py-2.5 border-b border-line dark:border-line-dark last:border-0 flex gap-3', !n.read && 'bg-[var(--mode)]/5')}>
                <span className="mt-0.5">{n.kind === 'deadline' ? <AlertTriangle size={15} className="text-orange-500" /> : n.kind === 'session' ? <Timer size={15} style={{ color: 'var(--mode)' }} /> : <Info size={15} className="faint" />}</span>
                <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{n.title}</div><div className="text-xs muted truncate">{n.body}</div><div className="text-[10px] faint mt-0.5">{new Date(n.at).toLocaleString()}</div></div>
              </div>
            )) : <div className="px-4 py-8 text-center text-sm muted">You’re all caught up.</div>}
          </div>
        </div>
      )}
    </div>
  );
}

// ───── quick capture ─────
function QuickCapture({ open, onClose }: { open: boolean; onClose: () => void }) {
  const d = useData();
  const blank = { name: '', description: '', priority: 'medium' as Priority, categoryId: '', deadline: '', projectId: '', dest: 'inbox' as 'inbox' | 'today' };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setF(blank); setErr(null); } }, [open]); // eslint-disable-line
  const save = () => {
    if (!f.name.trim()) { setErr('Task name is required.'); return; }
    addTask({ name: f.name, description: f.description, priority: f.priority, categoryId: f.categoryId || null, deadline: f.deadline || null, projectId: f.projectId || null, inInbox: f.dest === 'inbox', plannedDate: f.dest === 'today' ? todayKey() : null });
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Quick capture" footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save}>Capture</button></>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input className="w-full bg-transparent outline-none text-lg font-bold placeholder:italic placeholder:text-gray-300" placeholder="What needs doing?" value={f.name} onChange={(e) => { setF({ ...f, name: e.target.value }); setErr(null); }} data-autofocus aria-label="Task name" maxLength={200} />
        <textarea className="input min-h-[60px]" placeholder="Description (optional)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Priority"><select className="input" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Priority })}>{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></Field>
          <Field label="Deadline"><input type="date" className="input" value={f.deadline} onChange={(e) => setF({ ...f, deadline: e.target.value })} /></Field>
          <Field label="Project"><select className="input" value={f.projectId} onChange={(e) => setF({ ...f, projectId: e.target.value })}><option value="">No project</option>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field label="Category"><select className="input" value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}><option value="">No category</option>{d.categories.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        </div>
        <div className="flex gap-4 text-sm font-semibold">
          <label className="flex items-center gap-2"><input type="radio" checked={f.dest === 'inbox'} onChange={() => setF({ ...f, dest: 'inbox' })} /> Save to Inbox</label>
          <label className="flex items-center gap-2"><input type="radio" checked={f.dest === 'today'} onChange={() => setF({ ...f, dest: 'today' })} /> Plan for today</label>
        </div>
        {err && <div className="text-sm text-red-600">{err}</div>}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}

function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const groups: [string, [string, string[]][]][] = [
    ['Timer', [['Start / Pause timer', ['Space']], ['Switch to Pomodoro', ['1']], ['Switch to Short Break', ['2']], ['Switch to Long Break', ['3']]]],
    ['On task form', [['Focus on task name', ['Ctrl', 'T']], ['Increase task estimate', ['Ctrl', 'I']], ['Decrease task estimate', ['Ctrl', 'D']], ['Add note', ['Ctrl', 'N']], ['Add project', ['Ctrl', 'P']], ['Save task', ['Ctrl', 'Enter']]]],
    ['General', [['Add new task', ['T']], ['Open / Close Report', ['R']], ['Open / Close Setting', ['S']], ['Open small window', ['Ctrl', 'W']], ['Quick capture', ['Ctrl/⌘', 'K']], ['Close dialog', ['Esc']], ['Show shortcuts', ['?']]]],
  ];
  return (
    <Modal open={open} onClose={onClose} title="Keyboard shortcuts" wide>
      <div className="space-y-5">
        {groups.map(([g, rows]) => (
          <div key={g}>
            <div className="text-xs font-bold tracking-widest uppercase faint mb-2">{g}</div>
            <table className="w-full text-sm border border-line dark:border-line-dark">
              <tbody>{rows.map(([label, keys]) => <tr key={label} className="border-b border-line dark:border-line-dark last:border-0"><td className="px-4 py-2.5 border-r border-line dark:border-line-dark w-1/2">{label}</td><td className="px-4 py-2.5">{keys.map((k, i) => <span key={k}>{i > 0 && <span className="faint mx-1">+</span>}<kbd className="inline-block px-2 py-0.5 rounded bg-gray-100 dark:bg-white/10 text-xs font-bold">{k}</kbd></span>)}</td></tr>)}</tbody>
            </table>
          </div>
        ))}
        <p className="text-xs muted">Shortcuts are ignored while you type in a field. Some browsers reserve Ctrl+T, Ctrl+N and Ctrl+W for tabs and windows — inside the task form they work when the browser allows it; Alt+W also opens the small window.</p>
      </div>
    </Modal>
  );
}

function FloatingMini({ onClose }: { onClose: () => void }) {
  const [pos, setPos] = useState({ x: 16, y: 16 });
  const drag = useRef<{ sx: number; sy: number; x: number; y: number } | null>(null);
  return (
    <div className="fixed z-50 w-[280px] shadow-2xl rounded-2xl" style={{ right: pos.x, bottom: pos.y }}
      onPointerDown={(e) => { if ((e.target as HTMLElement).closest('button')) return; drag.current = { sx: e.clientX, sy: e.clientY, x: pos.x, y: pos.y }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { const g = drag.current; if (!g) return; setPos({ x: Math.max(0, g.x - (e.clientX - g.sx)), y: Math.max(0, g.y - (e.clientY - g.sy)) }); }}
      onPointerUp={() => { drag.current = null; }}>
      <button className="absolute -top-2 -right-2 z-10 w-7 h-7 rounded-full bg-ink text-white flex items-center justify-center" onClick={onClose} aria-label="Close small window"><X size={14} /></button>
      <div className="cursor-move"><TimerPanel variant="mini" /></div>
    </div>
  );
}

function ConfirmHost() {
  const [req, setReq] = useState<ConfirmReq | null>(null);
  useEffect(() => onConfirm(setReq), []);
  return (
    <Modal open={!!req} onClose={() => req?.resolve(false)} title={req?.title || ''} z={70} footer={<>
      <button className="btn-ghost" onClick={() => req?.resolve(false)}>Cancel</button>
      <button className={req?.danger ? 'btn-danger' : 'btn-primary'} onClick={() => req?.resolve(true)} data-autofocus>{req?.confirmLabel || 'OK'}</button>
    </>}>
      <p className="text-sm muted">{req?.body || 'Are you sure?'}</p>
    </Modal>
  );
}

function Toasts() {
  const [list, setList] = useState<Toast[]>([]);
  useEffect(() => onToasts(setList), []);
  return (
    <div className="fixed z-[80] bottom-20 lg:bottom-5 right-3 left-3 sm:left-auto sm:w-[360px] space-y-2 pointer-events-none" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="pointer-events-auto card px-4 py-3 flex gap-3 items-start">
          <span className={cx('mt-0.5 w-2 h-2 rounded-full shrink-0', t.tone === 'error' ? 'bg-red-500' : t.tone === 'warn' ? 'bg-orange-500' : t.tone === 'success' ? 'bg-green-500' : 'bg-[var(--mode)]')} />
          <div className="flex-1 min-w-0"><div className="text-sm font-semibold">{t.title}</div>{t.body && <div className="text-xs muted mt-0.5">{t.body}</div>}</div>
          <button className="faint hover:text-ink" onClick={() => dismissToast(t.id)} aria-label="Dismiss"><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}
