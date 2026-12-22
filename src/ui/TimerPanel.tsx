import { useEffect, useState } from 'react';
import { RotateCcw, SkipForward, Pause, Play } from 'lucide-react';
import type { TimerMode } from '../types';
import { useData } from '../lib/store';
import { MODE_LABEL, elapsedMs, remainingMs, reset, sessionNumberToday, skip, start, pause, switchMode, useTimer } from '../lib/timer';
import { confirmDialog } from '../lib/services';
import { fmtCountdown } from '../lib/time';
import { cx, Dot } from './kit';

export function useNow(ms = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

export async function guardedSwitch(mode: TimerMode, current: TimerMode, status: string, elapsed: number) {
  if (mode === current && status === 'idle') return;
  if (status !== 'idle' && elapsed > 5000) {
    const ok = await confirmDialog('The timer is still running', current === 'pomodoro' ? 'Switching ends this focus session. Time over 1 minute is kept as an interrupted session.' : 'Switching ends this break.', { confirmLabel: 'Switch' });
    if (!ok) return;
  }
  switchMode(mode);
}

export function TimerPanel({ variant = 'full' }: { variant?: 'full' | 'compact' | 'mini' }) {
  const d = useData();
  const t = useTimer();
  const now = useNow();
  const rem = remainingMs(t, now);
  const el = elapsedMs(t, now);
  const progress = t.durationMs ? el / t.durationMs : 0;
  const task = d.tasks.find((x) => x.id === d.meta.currentTaskId);
  const runningTask = t.sessionId ? d.sessions.find((s) => s.id === t.sessionId) : null;
  const project = d.projects.find((p) => p.id === (runningTask?.projectId ?? task?.projectId));
  const label = runningTask ? runningTask.taskName : task?.name;
  const num = sessionNumberToday();
  const color = d.settings.colors[t.mode];

  useEffect(() => {
    if (variant !== 'full') return;
    document.title = t.status === 'idle' ? 'FocusFlow' : `${fmtCountdown(rem)} – ${t.mode === 'pomodoro' ? 'Time to focus!' : 'Time for a break!'}`;
  }, [rem, t.status, t.mode, variant]);

  const mainBtn = t.status === 'running'
    ? <button className="timer-btn" onClick={pause}>PAUSE</button>
    : <button className="timer-btn" onClick={start}>{t.status === 'paused' ? 'RESUME' : 'START'}</button>;

  if (variant === 'mini') {
    return (
      <div className="rounded-2xl text-white p-4 w-full" style={{ background: color }}>
        <div className="flex items-center justify-between text-xs font-semibold opacity-90"><span>{MODE_LABEL[t.mode]}</span><span>#{num}</span></div>
        <div className="timer-digits text-6xl text-center my-1">{fmtCountdown(rem)}</div>
        <div className="text-center text-sm font-semibold truncate">{label || 'No task selected'}</div>
        {project && <div className="text-center text-xs opacity-80 truncate">{project.name}</div>}
        <div className="h-1 rounded-full bg-white/25 mt-3 overflow-hidden"><div className="h-full bg-white" style={{ width: `${Math.min(100, progress * 100)}%` }} /></div>
        <div className="flex justify-center gap-2 mt-3">
          <button className="h-9 px-5 rounded-lg bg-white font-bold text-sm" style={{ color }} onClick={t.status === 'running' ? pause : start}>{t.status === 'running' ? 'Pause' : t.status === 'paused' ? 'Resume' : 'Start'}</button>
          <button className="h-9 w-9 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center" aria-label="Reset" onClick={reset}><RotateCcw size={16} /></button>
          <button className="h-9 w-9 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center" aria-label="Skip" onClick={skip}><SkipForward size={16} /></button>
        </div>
      </div>
    );
  }

  return (
    <div className={cx('rounded-2xl text-white relative overflow-hidden', variant === 'full' ? 'p-5 sm:p-7' : 'p-5')} style={{ background: 'rgba(255,255,255,.12)' }}>
      <style>{`.timer-btn{background:#fff;color:${color};font-weight:800;letter-spacing:.02em;border-radius:6px;height:${variant === 'full' ? 56 : 46}px;width:${variant === 'full' ? 200 : 150}px;font-size:${variant === 'full' ? 22 : 18}px;box-shadow:0 6px 0 rgb(235,235,235);transition:transform .1s, box-shadow .1s}.timer-btn:active{transform:translateY(6px);box-shadow:none}.timer-btn:focus-visible{outline:3px solid rgba(255,255,255,.7);outline-offset:3px}`}</style>
      <div className="flex justify-center gap-1 flex-wrap" role="tablist" aria-label="Timer mode">
        {(['pomodoro', 'short', 'long'] as TimerMode[]).map((m) => (
          <button key={m} role="tab" aria-selected={t.mode === m}
            className={cx('px-3 h-8 rounded-md text-sm sm:text-base transition', t.mode === m ? 'bg-black/15 font-bold' : 'hover:bg-white/10')}
            onClick={() => guardedSwitch(m, t.mode, t.status, el)}>
            {MODE_LABEL[m]}
          </button>
        ))}
      </div>
      <div className={cx('timer-digits text-center leading-none select-none', variant === 'full' ? 'text-[104px] sm:text-[132px] my-5' : 'text-[72px] my-3')} aria-live="off" aria-label={`${fmtCountdown(rem)} remaining`}>
        {fmtCountdown(rem)}
      </div>
      <div className="h-1 rounded-full bg-black/15 overflow-hidden mx-auto max-w-sm mb-6" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-white/90 transition-all" style={{ width: `${Math.min(100, progress * 100)}%` }} />
      </div>
      <div className="flex items-center justify-center gap-3">
        <button className="w-11 h-11 rounded-full hover:bg-white/15 flex items-center justify-center disabled:opacity-30" aria-label="Reset timer" onClick={async () => {
          if (t.status !== 'idle' && el > 5000 && !(await confirmDialog('Reset the timer?', t.mode === 'pomodoro' ? 'This session is not counted as a completed Pomodoro. Focus time over 1 minute is kept as interrupted.' : undefined, { confirmLabel: 'Reset' }))) return;
          reset();
        }} disabled={t.status === 'idle' && t.accumulatedMs === 0}><RotateCcw size={20} /></button>
        {mainBtn}
        <button className="w-11 h-11 rounded-full hover:bg-white/15 flex items-center justify-center" aria-label="Skip to next" onClick={async () => {
          if (t.mode === 'pomodoro' && t.status !== 'idle' && el > 5000 && !(await confirmDialog('Finish this round early?', 'A skipped Pomodoro is not counted as completed. Focus time over 1 minute is kept as interrupted.', { confirmLabel: 'Skip' }))) return;
          skip();
        }}><SkipForward size={20} /></button>
      </div>
      <div className="text-center mt-6">
        <div className="text-sm opacity-70">#{num}{t.status !== 'idle' && ` · ${t.status === 'paused' ? 'Paused' : t.mode === 'pomodoro' ? 'Focusing' : 'On break'}`}</div>
        <div className="text-lg font-semibold mt-0.5 truncate">{label || (t.mode === 'pomodoro' ? 'Time to focus!' : 'Time for a break!')}</div>
        {project && <div className="inline-flex items-center gap-1.5 text-xs font-semibold opacity-85 mt-1"><Dot color="#fff" size={6} />{project.name}</div>}
      </div>
    </div>
  );
}

export function MiniControls() {
  const t = useTimer();
  return t.status === 'running'
    ? <button className="btn-icon" onClick={pause} aria-label="Pause"><Pause size={16} /></button>
    : <button className="btn-icon" onClick={start} aria-label="Start"><Play size={16} /></button>;
}
