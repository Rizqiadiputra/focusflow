// ───────────────────────── Data access layer ─────────────────────────
// UI never touches storage directly. Two adapters:
//  1. LocalAdapter  — localStorage cache on this device (sync, always on).
//  2. CloudAdapter  — the viewer's private store (when the host provides one),
//     one document per item so edits on two devices don't overwrite each other.
// Swapping in PostgreSQL/Supabase later means replacing CloudAdapter only.

import type { AppData, CollectionKey, UserSettings } from '../types';
import { COLLECTIONS } from '../types';
import { DATA_VERSION, builtInTemplates, defaultSettings } from './seed';

const DATA_KEY = 'focusflow:data:v1';
const LOCAL_ONLY_KEY = 'focusflow:local-secrets:v1';

// ───── validation / migration ─────
export function normalize(raw: unknown): AppData | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<AppData>;
  const arr = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
  const settings: UserSettings = { ...defaultSettings(), ...(r.settings || {}), id: 'settings' };
  settings.colors = { ...defaultSettings().colors, ...(r.settings?.colors || {}) };
  if (!Array.isArray(settings.reviewQuestions) || !settings.reviewQuestions.length) settings.reviewQuestions = defaultSettings().reviewQuestions;
  const data: AppData = {
    version: DATA_VERSION,
    projects: arr(r.projects),
    categories: arr(r.categories),
    tasks: arr(r.tasks),
    sessions: arr(r.sessions),
    records: arr(r.records),
    events: arr(r.events),
    templates: arr(r.templates),
    reviews: arr(r.reviews),
    webhooks: arr(r.webhooks),
    webhookLogs: arr(r.webhookLogs),
    notifications: arr(r.notifications),
    settings,
    meta: {
      currentTaskId: r.meta?.currentTaskId ?? null,
      accessDays: arr<string>(r.meta?.accessDays),
      seededAt: r.meta?.seededAt ?? null,
    },
  };
  // make sure built-in templates exist
  for (const t of builtInTemplates()) if (!data.templates.some((x) => x.id === t.id)) data.templates.push(t);
  // basic shape checks
  data.tasks = data.tasks.filter((t) => t && typeof t.id === 'string' && typeof t.name === 'string');
  data.records = data.records.filter((x) => x && typeof x.id === 'string' && typeof x.start === 'number');
  return data;
}

// ───── local adapter ─────
export const LocalAdapter = {
  available(): boolean {
    try {
      const k = '__ff_probe';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
      return true;
    } catch {
      return false;
    }
  },
  load(): AppData | null {
    try {
      const s = localStorage.getItem(DATA_KEY);
      if (!s) return null;
      const d = normalize(JSON.parse(s));
      if (d) d.settings.todoistToken = LocalAdapter.loadSecret('todoist');
      return d;
    } catch {
      return null;
    }
  },
  save(data: AppData): boolean {
    try {
      const { todoistToken, ...rest } = data.settings;
      localStorage.setItem(DATA_KEY, JSON.stringify({ ...data, settings: { ...rest, todoistToken: '' } }));
      LocalAdapter.saveSecret('todoist', todoistToken);
      return true;
    } catch {
      return false;
    }
  },
  loadSecret(name: string): string {
    try {
      return JSON.parse(localStorage.getItem(LOCAL_ONLY_KEY) || '{}')[name] || '';
    } catch {
      return '';
    }
  },
  saveSecret(name: string, value: string) {
    try {
      const o = JSON.parse(localStorage.getItem(LOCAL_ONLY_KEY) || '{}');
      if (o[name] === value) return;
      o[name] = value;
      localStorage.setItem(LOCAL_ONLY_KEY, JSON.stringify(o));
    } catch {
      /* ignore */
    }
  },
  key: DATA_KEY,
};

// ───── cloud adapter (viewer-private store provided by the host) ─────
type Snap = { id: string; exists: boolean; data(): Record<string, unknown> | undefined; metadata: { fromCache: boolean; hasPendingWrites: boolean } };
type QSnap = { docs: Snap[]; metadata: { fromCache: boolean; hasPendingWrites: boolean } };
interface DocRef { set(d: Record<string, unknown>): Promise<void>; delete(): Promise<void>; get(): Promise<Snap>; collection(p: string): ColRef }
interface ColRef { doc(id: string): DocRef; get(): Promise<QSnap>; onSnapshot(n: (s: QSnap) => void, e?: (err: { code: string }) => void): () => void }
interface DB { doc(p: string): DocRef; collection(p: string): ColRef }

declare global {
  interface Window { claude?: { use(name: string): Promise<any> } }
}

export type SyncStatus = 'local' | 'connecting' | 'synced' | 'saving' | 'error' | 'offline-local';

export class CloudAdapter {
  private db: DB | null = null;
  private base = '';
  private synced = new Map<string, string>(); // `${col}/${id}` → json
  private queue: Promise<void> = Promise.resolve();
  private pending = 0;
  ready = false;
  cloudWasEmpty = false;
  needsFullPush = false;
  onStatus: (s: SyncStatus, detail?: string) => void = () => {};
  onRemote: (col: CollectionKey | 'settings', upserts: any[], removed: string[]) => void = () => {};

  async connect(): Promise<AppData | null | 'empty'> {
    const use = window.claude?.use;
    if (!use) return null;
    this.onStatus('connecting');
    try {
      const timeout = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
      const db = (await timeout(window.claude!.use('db'), 15000)) as DB | null;
      const user = (await timeout(window.claude!.use('user'), 15000)) as any;
      if (!db || !user) { this.onStatus('local'); return null; }
      const id = await user.id?.();
      if (!id) { this.onStatus('local'); return null; }
      this.db = db;
      this.base = `data/users/${id}`;
      const result = await timeout(this.initialLoad(), 20000);
      if (result === null) { this.onStatus('error', 'Cloud store did not answer — working on this device.'); this.db = null; return null; }
      this.ready = true;
      this.onStatus('synced');
      this.subscribe();
      return result;
    } catch (e) {
      this.onStatus('local');
      this.db = null;
      return null;
    }
  }

  private col(c: string): ColRef {
    return this.db!.doc(`${this.base}/${c}`).collection('items');
  }

  /** Wait for a confirmed (non-cache) snapshot of every collection. */
  private async initialLoad(): Promise<AppData | 'empty'> {
    const read = (c: string) =>
      new Promise<Snap[]>((resolve, reject) => {
        const unsub = this.col(c).onSnapshot(
          (s) => {
            if (s.metadata.fromCache) return;
            unsub();
            resolve(s.docs);
          },
          (err) => reject(err),
        );
      });
    const out: Record<string, any[]> = {};
    let total = 0;
    for (const c of COLLECTIONS) {
      const docs = await read(c);
      out[c] = docs.filter((d) => d.exists).map((d) => ({ ...(d.data() as object) }));
      total += out[c].length;
      for (const item of out[c]) this.synced.set(`${c}/${item.id}`, JSON.stringify(item));
    }
    const settingsSnap = await this.db!.doc(`${this.base}/settings`).get();
    const metaSnap = await this.db!.doc(`${this.base}/meta`).get();
    if (total === 0 && !settingsSnap.exists) {
      this.cloudWasEmpty = true;
      this.needsFullPush = true;
      return 'empty';
    }
    const settings = settingsSnap.exists ? (settingsSnap.data() as any) : undefined;
    const meta = metaSnap.exists ? (metaSnap.data() as any) : undefined;
    if (settings) this.synced.set('settings', JSON.stringify(settings));
    if (meta) this.synced.set('meta', JSON.stringify(meta));
    return { version: DATA_VERSION, ...(out as any), settings, meta } as AppData;
  }

  private subscribe() {
    for (const c of COLLECTIONS) {
      this.col(c).onSnapshot(
        (s) => {
          if (s.metadata.hasPendingWrites) return;
          const ups: any[] = [];
          const seen = new Set<string>();
          for (const d of s.docs) {
            if (!d.exists) continue;
            const item = { ...(d.data() as any) };
            seen.add(item.id);
            const j = JSON.stringify(item);
            if (this.synced.get(`${c}/${item.id}`) !== j) {
              this.synced.set(`${c}/${item.id}`, j);
              ups.push(item);
            }
          }
          const removed: string[] = [];
          if (!s.metadata.fromCache) {
            for (const k of [...this.synced.keys()]) {
              if (k.startsWith(c + '/')) {
                const id = k.slice(c.length + 1);
                if (!seen.has(id)) { this.synced.delete(k); removed.push(id); }
              }
            }
          }
          if (ups.length || removed.length) this.onRemote(c, ups, removed);
        },
        () => this.onStatus('error', 'Live sync stopped — changes still save on this device.'),
      );
    }
  }

  private enqueue(fn: () => Promise<void>) {
    this.pending++;
    this.onStatus('saving');
    this.queue = this.queue
      .then(async () => {
        for (let attempt = 0; attempt < 4; attempt++) {
          try { await fn(); return; } catch (e: any) {
            if (e?.code === 'quota_exceeded' || e?.code === 'invalid_argument') { this.onStatus('error', e.message || e.code); return; }
            await new Promise((r) => setTimeout(r, 400 * (attempt + 1) + Math.random() * 300));
          }
        }
        this.onStatus('error', 'Some changes could not reach the cloud store.');
      })
      .finally(() => {
        this.pending--;
        if (this.pending === 0) this.onStatus('synced');
      });
  }

  /** Push the differences between what the cloud has and `data`. */
  push(data: AppData) {
    if (!this.ready || !this.db) return;
    this.needsFullPush = false;
    for (const c of COLLECTIONS) {
      const items = data[c] as { id: string }[];
      const live = new Set<string>();
      for (const item of items) {
        live.add(item.id);
        const k = `${c}/${item.id}`;
        const j = JSON.stringify(item);
        if (this.synced.get(k) === j) continue;
        this.synced.set(k, j);
        const body = JSON.parse(j);
        this.enqueue(() => this.col(c).doc(safeId(item.id)).set(body));
      }
      for (const k of [...this.synced.keys()]) {
        if (!k.startsWith(c + '/')) continue;
        const id = k.slice(c.length + 1);
        if (!live.has(id)) {
          this.synced.delete(k);
          this.enqueue(() => this.col(c).doc(safeId(id)).delete());
        }
      }
    }
    const { todoistToken, ...settings } = data.settings; // secrets never leave this device
    const sj = JSON.stringify(settings);
    if (this.synced.get('settings') !== sj) {
      this.synced.set('settings', sj);
      this.enqueue(() => this.db!.doc(`${this.base}/settings`).set(JSON.parse(sj)));
    }
    const mj = JSON.stringify({ accessDays: data.meta.accessDays.slice(-800), seededAt: data.meta.seededAt, currentTaskId: data.meta.currentTaskId });
    if (this.synced.get('meta') !== mj) {
      this.synced.set('meta', mj);
      this.enqueue(() => this.db!.doc(`${this.base}/meta`).set(JSON.parse(mj)));
    }
  }
}

const safeId = (id: string) => id.replace(/[^A-Za-z0-9_\-.~:@+]/g, '_').slice(0, 180) || 'x';

export function exportBackup(data: AppData): string {
  const { todoistToken, ...settings } = data.settings;
  return JSON.stringify({ app: 'FocusFlow', exportedAt: new Date().toISOString(), ...data, settings }, null, 2);
}

export function parseBackup(text: string): AppData {
  let obj: any;
  try { obj = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
  if (!obj || obj.app !== 'FocusFlow') throw new Error('This is not a FocusFlow backup file.');
  const d = normalize(obj);
  if (!d) throw new Error('Backup content could not be read.');
  return d;
}
