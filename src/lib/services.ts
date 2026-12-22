// Side-effect services: notifications, webhooks, file downloads, toasts, confirm dialogs.
import type { AppNotification, WebhookEvent, WebhookLog } from '../types';
import { store } from './store';
import { uid } from './time';

// ───── toasts (in-app, always available) ─────
export interface Toast { id: string; title: string; body?: string; tone?: 'info' | 'success' | 'warn' | 'error'; action?: { label: string; run: () => void }[] }
type TL = (t: Toast[]) => void;
let toasts: Toast[] = [];
const toastListeners = new Set<TL>();
export function toast(t: Omit<Toast, 'id'>, ms = 4500) {
  const item = { ...t, id: uid() };
  toasts = [...toasts, item].slice(-4);
  toastListeners.forEach((l) => l(toasts));
  if (ms > 0) window.setTimeout(() => dismissToast(item.id), ms);
  return item.id;
}
export function dismissToast(id: string) {
  toasts = toasts.filter((x) => x.id !== id);
  toastListeners.forEach((l) => l(toasts));
}
export function onToasts(l: TL) {
  toastListeners.add(l);
  l(toasts);
  return () => { toastListeners.delete(l); };
}

// ───── confirm dialog (window.confirm is not available in every host) ─────
export interface ConfirmReq { title: string; body?: string; confirmLabel?: string; danger?: boolean; resolve(ok: boolean): void }
let confirmListener: ((r: ConfirmReq | null) => void) | null = null;
export function onConfirm(l: (r: ConfirmReq | null) => void) { confirmListener = l; }
export function confirmDialog(title: string, body?: string, opts: { confirmLabel?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => {
    if (!confirmListener) return resolve(true);
    confirmListener({ title, body, ...opts, resolve: (ok) => { confirmListener?.(null); resolve(ok); } });
  });
}

// ───── notification center + browser notifications ─────
export function pushNotification(kind: AppNotification['kind'], title: string, body: string, opts: { browser?: boolean; toast?: boolean } = {}) {
  const n: AppNotification = { id: uid(), at: Date.now(), kind, title, body, read: false };
  store.set((d) => ({ ...d, notifications: [n, ...d.notifications].slice(0, 150) }));
  if (opts.toast !== false) toast({ title, body, tone: kind === 'webhook' ? 'warn' : 'info' });
  if (opts.browser && store.get().settings.browserNotifications) browserNotify(title, body);
}

export function browserNotify(title: string, body: string) {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    new Notification(title, { body, tag: 'focusflow' });
  } catch {
    /* blocked by host */
  }
}

export async function requestNotificationPermission(): Promise<'granted' | 'denied' | 'unsupported'> {
  try {
    if (typeof Notification === 'undefined') return 'unsupported';
    const p = await Notification.requestPermission();
    return p === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'unsupported';
  }
}

// ───── webhooks ─────
export async function sendWebhook(hookId: string, url: string, event: WebhookEvent | 'test', payload: unknown) {
  const log: WebhookLog = { id: uid(), webhookId: hookId, event, at: Date.now(), ok: false, status: null, error: null };
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.hostname !== 'localhost') throw new Error('Only https:// URLs are allowed');
    const ctrl = new AbortController();
    const to = window.setTimeout(() => ctrl.abort(), 10000);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, sentAt: new Date().toISOString(), source: 'FocusFlow', data: payload }),
      signal: ctrl.signal,
    });
    window.clearTimeout(to);
    log.status = res.status;
    log.ok = res.ok;
    if (!res.ok) log.error = `HTTP ${res.status}`;
  } catch (e: any) {
    log.error = e?.name === 'AbortError' ? 'Timed out after 10 s' : e?.message?.includes('Failed to fetch') || e?.name === 'TypeError'
      ? 'Request blocked or unreachable (network policy, CORS or offline)'
      : String(e?.message || e);
  }
  store.set((d) => ({ ...d, webhookLogs: [log, ...d.webhookLogs].slice(0, 200) }));
  return log;
}

export function emitEvent(event: WebhookEvent, payload: unknown) {
  const hooks = store.get().webhooks.filter((h) => h.enabled && h.events.includes(event));
  for (const h of hooks) void sendWebhook(h.id, h.url, event, payload);
}

// ───── downloads ─────
let downloadsApi: { save(o: { filename: string; data: Blob | string }): Promise<unknown> } | null | undefined;
async function getDownloads() {
  if (downloadsApi !== undefined) return downloadsApi;
  try {
    downloadsApi = window.claude?.use ? await Promise.race([window.claude.use('downloads'), new Promise<null>((r) => setTimeout(() => r(null), 4000))]) : null;
  } catch {
    downloadsApi = null;
  }
  return downloadsApi;
}
// warm it up so the click handler isn't delayed
if (typeof window !== 'undefined') window.setTimeout(() => void getDownloads(), 1500);

export async function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const api = await getDownloads();
  if (api) {
    try {
      await api.save({ filename, data: blob });
      toast({ title: 'File ready', body: filename, tone: 'success' });
      return true;
    } catch (e: any) {
      if (e?.code === 'cancelled' || e?.code === 'declined') return false;
      /* fall through */
    }
  }
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast({ title: 'Download started', body: filename, tone: 'success' });
    return true;
  } catch {
    toast({ title: 'Download blocked', body: 'This browser frame does not allow downloads. Use Copy instead.', tone: 'error' });
    return false;
  }
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast({ title: 'Copied to clipboard', tone: 'success' });
  } catch {
    toast({ title: 'Copy failed', body: 'Clipboard is not available here.', tone: 'error' });
  }
}
