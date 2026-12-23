import { useEffect, useState } from 'preact/hooks';
import type { AudioSessionType, Settings as S } from '../types';
import { applyAudioSession, audioSessionSupported, silentPlaying, soundCheck, unlockAudio } from '../audio';
import { exportAll, importAll, setSetting } from '../db';
import { parsePlates } from '../logic/plates';
import { parseNum } from '../format';
import { loadVoiceIndex, speak, voiceClipCount } from '../voice';
import { clipIds } from '../logic/voice';
import { applyUpdate, checkForUpdate, versionText } from '../update';
import { useUpdateReady } from '../hooks';

const SESSION_HELP: Record<AudioSessionType, string> = {
  ambient: 'Beepen blandas med din musik. Följer ringkontakten.',
  transient: 'Beepen spelas ovanpå och kan sänka musiken en stund.',
  playback: 'Beepen pausar musiken och startar den inte igen.',
  auto: 'Låter iOS välja. Pausade musiken i testerna.',
};

export function Settings({ settings }: { settings: S }) {
  const [msg, setMsg] = useState('');
  const [persisted, setPersisted] = useState<string>('okänt');
  const [platesText, setPlatesText] = useState(settings.plates.join(', ').replace(/\./g, ','));
  const [checking, setChecking] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [clips, setClips] = useState(voiceClipCount());
  const [updMsg, setUpdMsg] = useState('');
  const [checkingUpd, setCheckingUpd] = useState(false);
  const updateReady = useUpdateReady();

  useEffect(() => {
    void loadVoiceIndex().then(setClips);
    void (async () => {
      try {
        if (navigator.storage?.persisted) setPersisted((await navigator.storage.persisted()) ? 'ja' : 'nej');
      } catch {
        /* ignoreras */
      }
    })();
  }, []);

  const doExport = async () => {
    try {
      const data = await exportAll();
      const json = JSON.stringify(data, null, 2);
      const name = `garagepasset-${new Date().toISOString().slice(0, 10)}.json`;
      const file = new File([json], name, { type: 'application/json' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        await setSetting('lastExportAt', Date.now());
        setMsg('Exporten delades.');
        return;
      }
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      await setSetting('lastExportAt', Date.now());
      setMsg(`Exporterade ${data.sessions.length} pass.`);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMsg('Export misslyckades: ' + (e as Error).message);
    }
  };

  const doImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const r = await importAll(data);
      setMsg(`Importerade ${r.sessions} pass. Tidigare data ersattes.`);
    } catch (e) {
      setMsg('Import misslyckades, inget har ändrats: ' + (e as Error).message);
    }
  };

  const doCheck = async () => {
    setChecking(true);
    const r = await unlockAudio(settings.audioSession);
    setMsg(`Ljudsession: ${r.session}. ${r.ok ? '' : 'Ljudet kunde inte förberedas. '}Du ska höra tre korta beep, tre olika signaler och en lång.`);
    await soundCheck();
    setChecking(false);
  };

  return (
    <div class="screen">
      <header class="topbar plain">
        <div class="brand">Inställningar</div>
      </header>

      <h2 class="h2">Ljud</h2>
      <section class="card">
        <label class="field">
          Ljudsession
          <select
            value={settings.audioSession}
            onChange={(e) => {
              const v = (e.currentTarget as HTMLSelectElement).value as AudioSessionType;
              void setSetting('audioSession', v);
              applyAudioSession(v);
            }}
          >
            <option value="ambient">Ambient (blandas med musik)</option>
            <option value="transient">Transient (sänker musiken)</option>
            <option value="playback">Playback (pausar musiken)</option>
            <option value="auto">Standard</option>
          </select>
        </label>
        <div class="muted small-text">{SESSION_HELP[settings.audioSession]}</div>
        <button class="btn" onClick={doCheck} disabled={checking}>
          Testa ljud
        </button>
        <div class="muted small-text">
          Ställ ringkontakten på ljud. Ambient följer den. Appen fungerar bäst med skärmen tänd och appen i förgrunden,
          annat ljud i en annan app tystar beepen.
        </div>
        <div class="muted small-text tnum">
          audioSession: {audioSessionSupported() ? 'stöds' : 'saknas'} · tyst loop: {silentPlaying() ? 'på' : 'av'}
        </div>
        <label class="field">
          Coachröst i flödespassen
          <select
            value={settings.voice ? 'on' : 'off'}
            onChange={(e) => void setSetting('voice', (e.currentTarget as HTMLSelectElement).value === 'on')}
          >
            <option value="on">På (ovanpå pip och signaler)</option>
            <option value="off">Av</option>
          </select>
        </label>
        <button
          class="btn"
          disabled={clips === 0}
          onClick={() => {
            void unlockAudio(settings.audioSession).then(() => speak(['ready', 'first', ...clipIds('Dead bug'), 'five']));
          }}
        >
          Testa röst
        </button>
        <div class="muted small-text">
          {clips > 0 ? `${clips} röstklipp installerade.` : 'Inga röstklipp installerade än. Rösten är av tills de är genererade.'}
        </div>
      </section>

      <h2 class="h2">Träning</h2>
      <section class="card">
        <label class="field">
          Stångens vikt (kg)
          <input
            class="text-input"
            inputMode="decimal"
            value={String(settings.barWeight).replace('.', ',')}
            onChange={(e) => {
              const n = parseNum((e.currentTarget as HTMLInputElement).value);
              if (n !== null && n > 0) void setSetting('barWeight', n);
            }}
          />
        </label>
        <label class="field">
          Skivor du har (kg, skilj med mellanslag)
          <input
            class="text-input"
            value={platesText}
            onInput={(e) => setPlatesText((e.currentTarget as HTMLInputElement).value)}
            onChange={() => {
              const p = parsePlates(platesText);
              if (p.length) void setSetting('plates', p);
            }}
          />
        </label>
        <label class="field">
          Nedräkning före HIIT (sekunder)
          <input
            class="text-input"
            inputMode="numeric"
            value={String(settings.leadInSec)}
            onChange={(e) => {
              const n = parseNum((e.currentTarget as HTMLInputElement).value);
              if (n !== null && n >= 0 && n <= 30) void setSetting('leadInSec', Math.round(n));
            }}
          />
        </label>
      </section>

      <h2 class="h2">Statistik</h2>
      <section class="card">
        <div class="muted small-text">
          {settings.statsFrom
            ? `Streak och antal pass räknas från ${new Date(settings.statsFrom).toLocaleDateString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' })}.`
            : 'Streak och antal pass räknas från ditt första pass.'}{' '}
          Vikter och historik rörs inte.
        </div>
        {confirmReset ? (
          <div class="col gap">
            <div class="small-text">Streak, antal pass, tid och lyft börjar om från noll. Det går att ångra genom att återställa räkningen.</div>
            <div class="row gap">
              <button
                class="btn danger grow"
                onClick={() => {
                  void setSetting('statsFrom', Date.now());
                  setConfirmReset(false);
                }}
              >
                Nollställ
              </button>
              <button class="btn grow" onClick={() => setConfirmReset(false)}>
                Avbryt
              </button>
            </div>
          </div>
        ) : (
          <div class="row gap">
            <button class="btn grow" onClick={() => setConfirmReset(true)}>
              Nollställ streak och pass
            </button>
            {settings.statsFrom > 0 && (
              <button class="btn grow" onClick={() => void setSetting('statsFrom', 0)}>
                Räkna allt igen
              </button>
            )}
          </div>
        )}
      </section>

      <h2 class="h2">Data</h2>
      <section class="card">
        <div class="muted small-text">
          All träning sparas lokalt i telefonen. Beständig lagring: {persisted}. Exportera då och då som säkerhetskopia.
        </div>
        <div class="muted small-text">
          Senaste export:{' '}
          {settings.lastExportAt ? new Date(settings.lastExportAt).toLocaleDateString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' }) : 'aldrig'}.
        </div>
        <div class="row gap">
          <button class="btn grow" onClick={doExport}>
            Exportera
          </button>
          <label class="btn grow filebtn">
            Importera
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => void doImport((e.currentTarget as HTMLInputElement).files?.[0])}
            />
          </label>
        </div>
        {msg && <div class="small-text" role="status">{msg}</div>}
      </section>

      <h2 class="h2">Om appen</h2>
      <section class="card">
        <div class="small-text tnum">Version: {versionText()}</div>
        {updateReady ? (
          <>
            <div class="small-text">En ny version är hämtad. Den börjar gälla när appen laddas om.</div>
            <button class="btn primary" onClick={applyUpdate}>
              Uppdatera nu
            </button>
          </>
        ) : (
          <button
            class="btn"
            disabled={checkingUpd}
            onClick={() => {
              setCheckingUpd(true);
              setUpdMsg('Söker…');
              void checkForUpdate().then((r) => {
                setCheckingUpd(false);
                setUpdMsg(
                  r === 'ready'
                    ? ''
                    : r === 'current'
                      ? 'Du har den senaste versionen.'
                      : r === 'offline'
                        ? 'Kunde inte nå servern. Kontrollera nätet och försök igen.'
                        : 'Uppdateringar sköts av webbläsaren i det här läget. Stäng appen helt och öppna den igen.',
                );
              });
            }}
          >
            Sök efter uppdatering
          </button>
        )}
        {updMsg && !updateReady && <div class="small-text" role="status">{updMsg}</div>}
        <div class="muted small-text">Appen laddas aldrig om av sig själv mitt i ett pass. Finns en ny version visas det här och på startsidan.</div>
      </section>
    </div>
  );
}
