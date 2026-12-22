import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { startCloud, useData } from './lib/store';
import { repairOrphans, startEngine, useTimer } from './lib/timer';
import { TimerPanel } from './ui/TimerPanel';

class Boundary extends React.Component<{ children: React.ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div style={{ padding: 24, fontFamily: 'system-ui' }}>
        <h2>Something went wrong</h2>
        <p>Your data is safe in this browser. Reload the page; if it keeps happening, download a backup from Settings › Data.</p>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, color: '#a00' }}>{String(this.state.err.message)}</pre>
        <button onClick={() => location.reload()} style={{ padding: '8px 14px' }}>Reload</button>
      </div>
    );
  }
}

/** Separate small window (opened via #mini where the browser allows a popup). */
function MiniApp() {
  const d = useData();
  const t = useTimer();
  React.useEffect(() => { document.documentElement.style.setProperty('--mode', d.settings.colors[t.mode]); document.body.style.background = d.settings.colors[t.mode]; }, [d.settings.colors, t.mode]);
  return <div style={{ padding: 8 }}><TimerPanel variant="mini" /></div>;
}

repairOrphans();
startEngine();
void startCloud();

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Boundary>{location.hash === '#mini' ? <MiniApp /> : <App />}</Boundary>
  </React.StrictMode>,
);
