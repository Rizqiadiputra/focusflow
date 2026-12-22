import { useSyncExternalStore } from 'react';
import type { AppData, CollectionKey } from '../types';
import { CloudAdapter, LocalAdapter, normalize, type SyncStatus } from './storage';
import { freshData } from './seed';
import { dateKey } from './time';

type Listener = () => void;

let state: AppData = LocalAdapter.load() ?? freshData(true);
const listeners = new Set<Listener>();
let saveTimer: number | undefined;
let cloudTimer: number | undefined;
export const cloud = new CloudAdapter();
let syncStatus: { status: SyncStatus; detail?: string } = { status: LocalAdapter.available() ? 'local' : 'offline-local' };
const syncListeners = new Set<Listener>();

// record that the app was accessed today
if (!state.meta.accessDays.includes(dateKey())) {
  state = { ...state, meta: { ...state.meta, accessDays: [...state.meta.accessDays, dateKey()] } };
}
LocalAdapter.save(state);

function emit() {
  listeners.forEach((l) => l());
}

function persist(immediate = false) {
  window.clearTimeout(saveTimer);
  const doSave = () => {
    if (!LocalAdapter.save(state)) setSync('offline-local', 'This browser is not keeping data — use Backup in Settings.');
  };
  if (immediate) doSave();
  else saveTimer = window.setTimeout(doSave, 250);
  window.clearTimeout(cloudTimer);
  cloudTimer = window.setTimeout(() => cloud.push(state), 700);
}

export const store = {
  get: () => state,
  /** Apply a pure update. Every user-facing change goes through here. */
  set(fn: (d: AppData) => AppData, opts: { immediate?: boolean } = {}) {
    const next = fn(state);
    if (next === state) return;
    state = next;
    emit();
    persist(opts.immediate);
  },
  replace(next: AppData) {
    state = next;
    emit();
    persist(true);
  },
  /** Re-read from localStorage (another window wrote). */
  reloadFromLocal() {
    const d = LocalAdapter.load();
    if (d) {
      state = d;
      emit();
    }
  },
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function useData(): AppData {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

// ───── sync status ─────
function setSync(status: SyncStatus, detail?: string) {
  syncStatus = { status, detail };
  syncListeners.forEach((l) => l());
}
export function useSync() {
  return useSyncExternalStore(
    (l) => { syncListeners.add(l); return () => syncListeners.delete(l); },
    () => syncStatus,
  );
}

// another window/tab of FocusFlow changed the data
window.addEventListener('storage', (e) => {
  if (e.key === LocalAdapter.key) store.reloadFromLocal();
});

// ───── cloud bootstrap ─────
cloud.onStatus = (s, d) => setSync(s, d);
cloud.onRemote = (col, ups, removed) => {
  state = applyRemote(state, col, ups, removed);
  emit();
  LocalAdapter.save(state);
};

function applyRemote(d: AppData, col: CollectionKey | 'settings', ups: any[], removed: string[]): AppData {
  if (col === 'settings') return d;
  const list = (d[col] as any[]).filter((x) => !removed.includes(x.id));
  for (const u of ups) {
    const i = list.findIndex((x) => x.id === u.id);
    if (i >= 0) list[i] = u;
    else list.push(u);
  }
  return { ...d, [col]: list };
}

export async function startCloud() {
  const res = await cloud.connect();
  if (res && res !== 'empty') {
    const merged = normalize({ ...res, settings: { ...(res.settings || state.settings), todoistToken: state.settings.todoistToken }, meta: res.meta || state.meta });
    if (merged) {
      if (!merged.meta.accessDays.includes(dateKey())) merged.meta.accessDays.push(dateKey());
      state = merged;
      emit();
      LocalAdapter.save(state);
    }
  }
  // when the cloud store is empty, nothing is written until the person changes something
}

/** First change after an empty cloud pushes everything the person has on this device. */
export function isCloudReady() {
  return cloud.ready;
}
