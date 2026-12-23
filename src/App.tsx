import { useErrorBoundary, useRef, useState } from 'preact/hooks';
import type { DayId, ExerciseState, Session } from './types';
import { DEFAULT_SETTINGS } from './types';
import {
  db,
  deloadSuggested,
  discardSession,
  finishSession,
  getActiveSession,
  getSettings,
  listDoneSessions,
  saveSession,
  setDeload,
  startSession,
  suggestNextDay,
} from './db';
import { useLive, useUpdateReady } from './hooks';
import { applyUpdate } from './update';
import { stopSilent, unlockAudio } from './audio';
import { allowScreenOff, keepScreenOn } from './wakelock';
import { engine } from './timer';
import { loadVoiceIndex, setVoiceEnabled } from './voice';
import { Home } from './ui/Home';
import { Pick } from './ui/Pick';
import { History, type HistoryView } from './ui/History';
import { Settings } from './ui/Settings';
import { Summary } from './ui/Summary';
import { Workout } from './ui/Workout';

void loadVoiceIndex();

type Tab = 'home' | 'history' | 'settings';

function TabIcon({ name }: { name: Tab }) {
  const common = { width: 26, height: 26, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true } as const;
  if (name === 'home')
    return (
      <svg {...common}>
        <path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
      </svg>
    );
  if (name === 'history')
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
    );
  return (
    <svg {...common}>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </svg>
  );
}
type View = 'tabs' | 'workout' | 'summary';

export function App() {
  const [tab, setTab] = useState<Tab>('home');
  const [view, setView] = useState<View>('tabs');
  const [picking, setPicking] = useState(false);
  const [histView, setHistView] = useState<HistoryView>('sessions');
  const updateReady = useUpdateReady();
  const [working, setWorking] = useState<Session | null>(null);
  const [summary, setSummary] = useState<Session | null>(null);
  const [error, setError] = useState('');
  const ref = useRef<Session | null>(null);
  // Fångar renderingsfel så att skärmen aldrig blir helsvart utan väg tillbaka
  const [crash, resetCrash] = useErrorBoundary();

  const settings = useLive(getSettings, []);
  const active = useLive(getActiveSession, []);
  const done = useLive(listDoneSessions, []);
  const next = useLive(suggestNextDay, []);
  const suggested = useLive(deloadSuggested, []);
  const statesRows = useLive(() => db.exerciseState.toArray(), []);

  if (!settings || !done || !next) return <div class="screen muted">Laddar…</div>;
  const cfg = settings ?? DEFAULT_SETTINGS;
  setVoiceEnabled(cfg.voice);
  const states: Record<string, ExerciseState | undefined> = {};
  (statesRows ?? []).forEach((r) => (states[r.exerciseId] = r));

  const enter = (s: Session) => {
    ref.current = s;
    setWorking(s);
    setPicking(false);
    setView('workout');
  };

  const cleanup = () => {
    engine.stop();
    stopSilent();
    void allowScreenOff();
  };

  const onStart = (day: DayId) => {
    // Måste ske direkt i tryckhändelsen så att iOS låter oss spela ljud
    void unlockAudio(cfg.audioSession);
    void keepScreenOn();
    try {
      void navigator.storage?.persist?.();
    } catch {
      /* ignoreras */
    }
    startSession(day)
      .then(enter)
      .catch((e: Error) => setError('Kunde inte starta passet: ' + e.message));
  };

  const onResume = () => {
    if (!active) return;
    void unlockAudio(cfg.audioSession);
    void keepScreenOn();
    enter(active);
  };

  const change = (fn: (s: Session) => Session) => {
    const cur = ref.current;
    if (!cur) return;
    const n = fn(cur);
    ref.current = n;
    setWorking(n);
    saveSession(n).catch((e: Error) => setError('Kunde inte spara: ' + e.message));
  };

  const onFinish = async () => {
    const cur = ref.current;
    if (!cur || cur.id === undefined) return;
    try {
      const d = await finishSession(cur.id);
      cleanup();
      ref.current = null;
      setWorking(null);
      setSummary(d);
      setView('summary');
    } catch (e) {
      setError('Kunde inte spara passet: ' + (e as Error).message);
    }
  };

  const onDiscard = async () => {
    const cur = ref.current;
    if (cur?.id !== undefined) await discardSession(cur.id);
    cleanup();
    ref.current = null;
    setWorking(null);
    setView('tabs');
  };

  const toHome = () => {
    cleanup();
    ref.current = null;
    setWorking(null);
    setView('tabs');
    setTab('home');
    setPicking(false);
    resetCrash();
  };

  if (crash) {
    return (
      <div class="screen">
        <h1 class="h1">Något gick fel</h1>
        <p class="muted">{String((crash as Error)?.message ?? crash)}</p>
        <div class="col gap">
          <button class="btn primary xl" onClick={toHome}>
            Till Hem
          </button>
          {active?.id !== undefined && (
            <button
              class="btn ghost"
              onClick={() => {
                void discardSession(active.id as number).then(toHome);
              }}
            >
              Släng pågående pass
            </button>
          )}
        </div>
      </div>
    );
  }

  if (view === 'workout' && working) {
    return (
      <>
        <Workout
          session={working}
          settings={cfg}
          states={states}
          onChange={change}
          onFinish={onFinish}
          onDiscard={onDiscard}
          onBack={() => setView('tabs')}
        />
        {error && <div class="toast" onClick={() => setError('')}>{error}</div>}
      </>
    );
  }

  if (view === 'summary' && summary) {
    return <Summary session={summary} done={done} settings={cfg} onClose={() => setView('tabs')} />;
  }

  return (
    <>
      {tab === 'home' && picking && !active && <Pick done={done} next={next} settings={cfg} onStart={onStart} onBack={() => setPicking(false)} />}
      {tab === 'home' && !(picking && !active) && (
        <Home
          active={active}
          done={done}
          next={next}
          deloadSuggested={!!suggested}
          settings={cfg}
          onTrain={() => setPicking(true)}
          onResume={onResume}
          onDiscardActive={() => {
            if (active?.id !== undefined) void discardSession(active.id);
          }}
          onSetDeload={(on) => void setDeload(on)}
          updateReady={updateReady}
          onUpdate={applyUpdate}
          onOpenSettings={() => setTab('settings')}
          onOpenProgress={() => {
            setHistView('exercises');
            setTab('history');
          }}
        />
      )}
      {tab === 'history' && <History sessions={done} view={histView} onView={setHistView} onDelete={(id) => void discardSession(id)} />}
      {tab === 'settings' && <Settings settings={cfg} />}
      {error && <div class="toast" onClick={() => setError('')}>{error}</div>}
      <nav class="tabbar" aria-label="Huvudmeny">
        {(
          [
            ['home', 'Hem'],
            ['history', 'Historik'],
            ['settings', 'Inställningar'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            class={tab === id ? 'on' : ''}
            onClick={() => {
              setTab(id);
              if (id === 'home') setPicking(false);
            }}
            aria-current={tab === id ? 'page' : undefined}
            aria-label={label}
            title={label}
          >
            <TabIcon name={id} />
          </button>
        ))}
      </nav>
    </>
  );
}
