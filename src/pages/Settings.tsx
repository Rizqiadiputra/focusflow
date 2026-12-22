import { useRef, useState } from 'react';
import { Clock, CheckSquare, Volume2, Palette, Bell, BarChart3, Puzzle, Database, Play, ExternalLink, Trash2, Plus, Send } from 'lucide-react';
import { useData, store, useSync } from '../lib/store';
import { clearSampleData, deleteWebhook, loadSampleData, resetAllData, restoreData, saveWebhook, updateSettings } from '../lib/actions';
import { confirmDialog, copyText, downloadFile, requestNotificationPermission, sendWebhook, toast, browserNotify } from '../lib/services';
import { exportBackup, parseBackup } from '../lib/storage';
import { exportTasksCsv, importRowsToTasks } from '../lib/csv';
import { fetchTodoistTasks } from '../lib/todoist';
import { playAlarm, previewFocusSound, unlockAudio } from '../lib/sound';
import { syncDurations } from '../lib/timer';
import { todayKey } from '../lib/time';
import { ColorPicker, Field, Modal, PageHeader, Segmented, Toggle, cx } from '../ui/kit';
import { ImportCsvButton } from './Tasks';
import type { UserSettings, WebhookConfig, WebhookEvent } from '../types';

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-b border-line dark:border-line-dark last:border-0">
      <div className="min-w-[180px]"><div className="font-semibold">{label}</div>{hint && <div className="text-xs muted max-w-md">{hint}</div>}</div>
      <div className="flex items-center gap-2 flex-wrap">{children}</div>
    </div>
  );
}
function Section({ id, icon, title, children }: { id: string; icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section id={`set-${id}`} className="card p-5 scroll-mt-24">
      <h2 className="flex items-center gap-2 text-sm font-bold tracking-wide uppercase muted mb-1">{icon}{title}</h2>
      {children}
    </section>
  );
}
const num = (v: string, min: number, max: number) => Math.max(min, Math.min(max, parseInt(v.replace(/\D/g, '') || String(min), 10)));

const EVENTS: { id: WebhookEvent; label: string }[] = [
  { id: 'task.created', label: 'Task Created' },
  { id: 'task.completed', label: 'Task Completed' },
  { id: 'pomodoro.completed', label: 'Pomodoro Completed' },
  { id: 'session.started', label: 'Focus Session Started' },
  { id: 'session.ended', label: 'Focus Session Ended' },
  { id: 'review.completed', label: 'Daily Review Completed' },
];

export default function SettingsPage({ openMini }: { openMini: () => void }) {
  const d = useData();
  const s = d.settings;
  const sync = useSync();
  const set = (p: Partial<UserSettings>) => updateSettings(p);
  const fileRef = useRef<HTMLInputElement>(null);
  const [hook, setHook] = useState<Partial<WebhookConfig> | null>(null);
  const [hookErr, setHookErr] = useState<string | null>(null);
  const [todoistBusy, setTodoistBusy] = useState(false);
  const notifPerm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  const sampleCount = d.tasks.filter((t) => t.isSample).length + d.records.filter((r) => r.isSample).length;

  const timeInput = (key: 'pomodoroMin' | 'shortMin' | 'longMin', label: string) => (
    <Field label={label}><input className="input w-24" inputMode="numeric" value={s[key]} onChange={(e) => { set({ [key]: num(e.target.value, 1, 180) } as Partial<UserSettings>); window.setTimeout(syncDurations, 0); }} /></Field>
  );

  return (
    <div className="max-w-[860px] mx-auto">
      <PageHeader title="Settings" sub="Changes save automatically." />
      <div className="flex gap-2 overflow-x-auto pb-2 mb-3 -mx-1 px-1">
        {[['timer', 'Timer'], ['task', 'Task'], ['sound', 'Sound'], ['theme', 'Theme'], ['notification', 'Notification'], ['report', 'Report'], ['integration', 'Integration'], ['data', 'Data']].map(([id, l]) => (
          <button key={id} className="btn-outline h-8 text-xs shrink-0" onClick={() => document.getElementById(`set-${id}`)?.scrollIntoView({ behavior: 'smooth' })}>{l}</button>
        ))}
      </div>
      <div className="space-y-4">
        <Section id="timer" icon={<Clock size={15} />} title="Timer">
          <div className="font-semibold mt-3 mb-2">Time (minutes)</div>
          <div className="flex flex-wrap gap-4 pb-3 border-b border-line dark:border-line-dark">{timeInput('pomodoroMin', 'Pomodoro')}{timeInput('shortMin', 'Short Break')}{timeInput('longMin', 'Long Break')}</div>
          <Row label="Auto Start Breaks"><Toggle checked={s.autoStartBreaks} onChange={(v) => set({ autoStartBreaks: v })} label="Auto start breaks" /></Row>
          <Row label="Auto Start Pomodoros"><Toggle checked={s.autoStartPomodoros} onChange={(v) => set({ autoStartPomodoros: v })} label="Auto start pomodoros" /></Row>
          <Row label="Long Break interval" hint="Long break after this many completed Pomodoros."><input className="input w-20 text-center" inputMode="numeric" value={s.longBreakInterval} onChange={(e) => set({ longBreakInterval: num(e.target.value, 1, 12) })} aria-label="Long break interval" /></Row>
          <Row label="Daily Pomodoro target" hint="Used for target achievement and the productivity score."><input className="input w-20 text-center" inputMode="numeric" value={s.dailyTargetPomos} onChange={(e) => set({ dailyTargetPomos: num(e.target.value, 1, 30) })} aria-label="Daily target" /></Row>
        </Section>

        <Section id="task" icon={<CheckSquare size={15} />} title="Task">
          <Row label="Auto Check Tasks" hint="Mark a task done automatically when actual pomodoros reach the estimate. Off by default."><Toggle checked={s.autoCheckTasks} onChange={(v) => set({ autoCheckTasks: v })} label="Auto check tasks" /></Row>
          <Row label="Check to Bottom" hint="Move completed tasks to the bottom of the list."><Toggle checked={s.checkToBottom} onChange={(v) => set({ checkToBottom: v })} label="Check to bottom" /></Row>
        </Section>

        <Section id="sound" icon={<Volume2 size={15} />} title="Sound">
          <Row label="Alarm Sound">
            <select className="input w-36" value={s.alarmSound} onChange={(e) => { set({ alarmSound: e.target.value as UserSettings['alarmSound'] }); unlockAudio(); playAlarm({ ...s, alarmSound: e.target.value as UserSettings['alarmSound'] }, 1); }} aria-label="Alarm sound">
              {['bell', 'digital', 'kitchen', 'bird', 'wood', 'none'].map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}
            </select>
            <button className="btn-outline h-10 w-10 px-0" aria-label="Preview alarm" onClick={() => { unlockAudio(); playAlarm(s, 1); }}><Play size={15} /></button>
          </Row>
          <Row label="Alarm volume"><span className="text-sm muted w-8 tabular-nums">{s.alarmVolume.toFixed(1)}</span><input type="range" min={0} max={1} step={0.1} value={s.alarmVolume} onChange={(e) => set({ alarmVolume: Number(e.target.value) })} aria-label="Alarm volume" className="w-40" /></Row>
          <Row label="Alarm repeat"><input className="input w-20 text-center" inputMode="numeric" value={s.alarmRepeat} onChange={(e) => set({ alarmRepeat: num(e.target.value, 1, 10) })} aria-label="Repeat" /></Row>
          <Row label="Focus Sound" hint="Plays while a Pomodoro is running.">
            <select className="input w-40" value={s.focusSound} onChange={(e) => set({ focusSound: e.target.value as UserSettings['focusSound'] })} aria-label="Focus sound">
              <option value="none">None</option><option value="ticking_fast">Ticking fast</option><option value="ticking_slow">Ticking slow</option><option value="white_noise">White noise</option><option value="brown_noise">Brown noise</option>
            </select>
            <button className="btn-outline h-10 w-10 px-0" aria-label="Preview focus sound" disabled={s.focusSound === 'none'} onClick={() => { unlockAudio(); previewFocusSound(s.focusSound, s.focusVolume); }}><Play size={15} /></button>
          </Row>
          <Row label="Focus sound volume"><span className="text-sm muted w-8 tabular-nums">{s.focusVolume.toFixed(1)}</span><input type="range" min={0} max={1} step={0.1} value={s.focusVolume} onChange={(e) => set({ focusVolume: Number(e.target.value) })} aria-label="Focus volume" className="w-40" /></Row>
        </Section>

        <Section id="theme" icon={<Palette size={15} />} title="Theme">
          {(['pomodoro', 'short', 'long'] as const).map((m) => (
            <Row key={m} label={`${m === 'pomodoro' ? 'Pomodoro' : m === 'short' ? 'Short Break' : 'Long Break'} color`}>
              <ColorPicker value={s.colors[m]} onChange={(c) => set({ colors: { ...s.colors, [m]: c } })} />
            </Row>
          ))}
          <Row label="Reset colors"><button className="btn-outline h-9" onClick={() => set({ colors: { pomodoro: '#ba4949', short: '#38858a', long: '#397097' } })}>Red · Teal · Blue</button></Row>
          <Row label="Appearance"><Segmented value={s.appearance} onChange={(v) => set({ appearance: v })} options={[{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }, { id: 'system', label: 'System' }]} /></Row>
          <Row label="Hour Format"><Segmented value={s.hourFormat} onChange={(v) => set({ hourFormat: v })} options={[{ id: '24', label: '24-hour' }, { id: '12', label: '12-hour' }]} /></Row>
          <Row label="Dark Mode when running" hint="Switch to dark mode while the timer runs."><Toggle checked={s.darkWhenRunning} onChange={(v) => set({ darkWhenRunning: v })} label="Dark mode when running" /></Row>
          <Row label="Tint app with timer color when running" hint="During a session, the app accent and header follow the timer theme."><Toggle checked={s.tintWhenRunning} onChange={(v) => set({ tintWhenRunning: v })} label="Tint when running" /></Row>
          <Row label="Small Window" hint="Compact timer. Opens a separate window where the browser allows it; otherwise a floating mini timer."><button className="btn-outline h-9" onClick={openMini}>Open <ExternalLink size={14} /></button></Row>
        </Section>

        <Section id="notification" icon={<Bell size={15} />} title="Notification">
          <Row label="Browser / desktop notifications" hint={notifPerm === 'unsupported' ? 'Not supported in this browser frame — in-app alerts are used instead.' : notifPerm === 'denied' ? 'Blocked by the browser. Allow notifications for this site in browser settings.' : 'Shows a system notification when a session ends.'}>
            <Toggle checked={s.browserNotifications && notifPerm === 'granted'} onChange={async (v) => {
              if (!v) return set({ browserNotifications: false });
              const p = await requestNotificationPermission();
              if (p === 'granted') { set({ browserNotifications: true }); browserNotify('Notifications on', 'FocusFlow will notify you when sessions end.'); }
              else toast({ title: p === 'denied' ? 'Notifications blocked' : 'Notifications not available here', body: 'In-app alerts and sounds still work.', tone: 'warn' });
            }} label="Browser notifications" />
          </Row>
          <Row label="Session completion alerts" hint="In-app alert + notification center entry when a session ends."><Toggle checked={s.completionAlerts} onChange={(v) => set({ completionAlerts: v })} label="Completion alerts" /></Row>
          <Row label="Reminder" hint="“Last N min” warns before the end; “Every N min” reminds at intervals. 0 = off.">
            <select className="input w-28" value={s.reminderType} onChange={(e) => set({ reminderType: e.target.value as 'last' | 'every' })} aria-label="Reminder type"><option value="last">Last</option><option value="every">Every</option></select>
            <input className="input w-20 text-center" inputMode="numeric" value={s.reminderMin} onChange={(e) => set({ reminderMin: num(e.target.value, 0, 120) })} aria-label="Reminder minutes" /><span className="text-sm">min</span>
          </Row>
        </Section>

        <Section id="report" icon={<BarChart3 size={15} />} title="Report">
          <Row label="Start of the week"><select className="input w-36" value={s.weekStart} onChange={(e) => set({ weekStart: e.target.value as 'monday' | 'sunday' })} aria-label="Week start"><option value="monday">Monday</option><option value="sunday">Sunday</option></select></Row>
          <Row label="Default reporting period"><Segmented value={s.defaultPeriod} onChange={(v) => set({ defaultPeriod: v })} options={[{ id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }, { id: 'year', label: 'Year' }]} /></Row>
          <Row label="Time format"><Segmented value={s.hourFormat} onChange={(v) => set({ hourFormat: v })} options={[{ id: '24', label: '24-hour' }, { id: '12', label: '12-hour' }]} /></Row>
        </Section>

        <Section id="integration" icon={<Puzzle size={15} />} title="Integration">
          <div className="py-3 border-b border-line dark:border-line-dark">
            <div className="font-semibold">Todoist</div>
            <div className="text-xs muted mb-2">Paste your personal API token (Todoist › Settings › Integrations › Developer). It stays on this device only and is never synced or exported. Duplicates are skipped; priorities and due dates are mapped.</div>
            <div className="flex flex-wrap gap-2">
              <input type="password" autoComplete="off" className="input flex-1 min-w-[220px]" placeholder="Todoist API token" value={s.todoistToken} onChange={(e) => set({ todoistToken: e.target.value.trim() })} aria-label="Todoist API token" />
              <button className="btn-primary" disabled={todoistBusy || !s.todoistToken} onClick={async () => {
                setTodoistBusy(true);
                try {
                  const rows = await fetchTodoistTasks(s.todoistToken);
                  const res = importRowsToTasks(store.get(), rows, null, true);
                  store.replace(res.data);
                  toast({ title: `Imported ${res.added} Todoist task(s) to Inbox`, body: `${res.skipped} already imported`, tone: 'success' }, 7000);
                } catch (e: any) {
                  toast({ title: 'Todoist import failed', body: e.message, tone: 'error' }, 9000);
                } finally { setTodoistBusy(false); }
              }}>{todoistBusy ? 'Importing…' : 'Connect & import'}</button>
            </div>
            <div className="flex items-center gap-2 mt-2 text-xs muted">CSV fallback: export a project from Todoist as CSV and import it here. <ImportCsvButton inbox /></div>
          </div>
          <div className="py-3">
            <div className="flex items-center justify-between"><div><div className="font-semibold">Webhooks</div><div className="text-xs muted">HTTP POST with a JSON payload on the events you choose.</div></div><button className="btn-outline h-9" onClick={() => { setHookErr(null); setHook({ name: '', url: 'https://', events: ['pomodoro.completed'], enabled: true }); }}><Plus size={15} /> Add</button></div>
            {d.webhooks.map((h) => {
              const logs = d.webhookLogs.filter((l) => l.webhookId === h.id).slice(0, 5);
              return (
                <div key={h.id} className="mt-3 rounded-xl border border-line dark:border-line-dark p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Toggle checked={h.enabled} onChange={(v) => saveWebhook({ ...h, enabled: v })} label="Enabled" />
                    <div className="flex-1 min-w-0"><div className="font-semibold text-sm truncate">{h.name || 'Webhook'}</div><div className="text-xs muted truncate">{h.url}</div></div>
                    <button className="btn-outline h-8 text-xs" onClick={async () => { const l = await sendWebhook(h.id, h.url, 'test', { message: 'FocusFlow test event' }); toast({ title: l.ok ? 'Test delivered' : 'Test failed', body: l.ok ? `HTTP ${l.status}` : l.error || '', tone: l.ok ? 'success' : 'error' }); }}><Send size={13} /> Test</button>
                    <button className="btn-ghost h-8 text-xs" onClick={() => { setHookErr(null); setHook(h); }}>Edit</button>
                    <button className="btn-icon" aria-label="Delete webhook" onClick={async () => { if (await confirmDialog('Delete this webhook?', undefined, { danger: true })) deleteWebhook(h.id); }}><Trash2 size={15} /></button>
                  </div>
                  <div className="text-xs muted mt-1">{h.events.map((e) => EVENTS.find((x) => x.id === e)?.label).join(', ')}</div>
                  {logs.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {logs.map((l) => <div key={l.id} className="text-xs flex gap-2"><span className={l.ok ? 'text-green-600' : 'text-red-600'}>{l.ok ? '●' : '●'}</span><span className="tabular-nums faint">{new Date(l.at).toLocaleString()}</span><span>{l.event}</span><span className={l.ok ? 'muted' : 'text-red-600'}>{l.ok ? `HTTP ${l.status}` : l.error}</span></div>)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Section>

        <Section id="data" icon={<Database size={15} />} title="Data">
          <Row label="Storage" hint={sync.detail || (sync.status === 'synced' || sync.status === 'saving' ? 'Saved to your private account store and cached on this device.' : 'Saved in this browser on this device. Use Backup regularly.')}>
            <span className={cx('chip h-7 px-2.5', sync.status === 'error' ? 'bg-red-100 text-red-700' : sync.status === 'synced' || sync.status === 'saving' ? 'bg-green-100 text-green-700' : 'bg-gray-100 dark:bg-white/10')}>{sync.status === 'synced' ? 'Synced' : sync.status === 'saving' ? 'Saving…' : sync.status === 'connecting' ? 'Connecting…' : sync.status === 'error' ? 'Sync issue' : 'This device'}</span>
          </Row>
          <Row label="Backup" hint="Full JSON backup of tasks, projects, sessions, records, reviews, templates and settings.">
            <button className="btn-outline h-9" onClick={() => downloadFile(`focusflow-backup-${todayKey()}.json`, exportBackup(d), 'application/json')}>Download backup</button>
            <button className="btn-ghost h-9" onClick={() => copyText(exportBackup(d))}>Copy</button>
          </Row>
          <Row label="Restore" hint="Replaces all current data with the backup file.">
            <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = '';
              if (!f) return;
              try {
                const data = parseBackup(await f.text());
                if (await confirmDialog('Restore this backup?', `${data.tasks.length} tasks and ${data.records.length} focus records will replace your current data.`, { confirmLabel: 'Restore', danger: true })) { restoreData(data); toast({ title: 'Backup restored', tone: 'success' }); }
              } catch (err: any) { toast({ title: 'Restore failed', body: err.message, tone: 'error' }); }
            }} />
            <button className="btn-outline h-9" onClick={() => fileRef.current?.click()}>Choose file</button>
          </Row>
          <Row label="Tasks CSV"><ImportCsvButton /><button className="btn-outline h-10" onClick={() => downloadFile(`focusflow-tasks-${todayKey()}.csv`, exportTasksCsv(d), 'text/csv')}>Export CSV</button></Row>
          <Row label="Sample data" hint={sampleCount ? `${sampleCount} sample tasks/records are marked “Sample”.` : 'No sample data loaded.'}>
            {sampleCount ? <button className="btn-outline h-9" onClick={async () => { if (await confirmDialog('Remove all sample data?', 'Only records marked “Sample” are removed.', { confirmLabel: 'Remove', danger: true })) clearSampleData(); }}>Remove sample data</button>
              : <button className="btn-outline h-9" onClick={loadSampleData}>Load sample data</button>}
          </Row>
          <Row label="Reset everything" hint="Deletes all tasks, projects, sessions, records and reviews. Download a backup first.">
            <button className="btn-danger h-9" onClick={async () => { if (await confirmDialog('Delete ALL FocusFlow data?', 'This cannot be undone. Download a backup first if you may need it.', { confirmLabel: 'Delete everything', danger: true })) resetAllData(); }}>Reset all data</button>
          </Row>
        </Section>
      </div>

      <Modal open={!!hook} onClose={() => setHook(null)} title={hook?.id ? 'Edit webhook' : 'Add webhook'} footer={<>
        <button className="btn-ghost" onClick={() => setHook(null)}>Cancel</button>
        <button className="btn-primary" onClick={() => { const e = saveWebhook(hook as WebhookConfig); if (e) setHookErr(e); else setHook(null); }}>Save</button>
      </>}>
        {hook && (
          <div className="space-y-3">
            <Field label="Name"><input className="input" value={hook.name || ''} onChange={(e) => setHook({ ...hook, name: e.target.value })} placeholder="e.g. Zapier, n8n, Make" /></Field>
            <Field label="Webhook URL *" hint="HTTPS only. Requests are sent from your browser."><input className="input" value={hook.url || ''} onChange={(e) => setHook({ ...hook, url: e.target.value.trim() })} data-autofocus /></Field>
            <div><div className="label">Events</div>
              <div className="grid sm:grid-cols-2 gap-2">
                {EVENTS.map((ev) => (
                  <label key={ev.id} className="flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4" checked={hook.events?.includes(ev.id) || false} onChange={(e) => setHook({ ...hook, events: e.target.checked ? [...(hook.events || []), ev.id] : (hook.events || []).filter((x) => x !== ev.id) })} />{ev.label}</label>
                ))}
              </div>
            </div>
            <pre className="text-[11px] bg-gray-50 dark:bg-white/5 rounded-xl p-3 overflow-x-auto">{`POST ${hook.url || 'https://…'}\nContent-Type: application/json\n\n{ "event": "pomodoro.completed",\n  "sentAt": "2026-12-21T09:25:00Z",\n  "source": "FocusFlow",\n  "data": { "task": "…", "count": 3, "focusMinutes": 25 } }`}</pre>
            {hookErr && <div className="text-sm text-red-600">{hookErr}</div>}
          </div>
        )}
      </Modal>
    </div>
  );
}
