/**
 * Coachröst: förgenererade mp3-klipp (public/voice) som spelas ovanpå pip och chime.
 * Ett enda ljudelement återanvänds för alla klipp. Det låses upp i en tryckhändelse, på samma sätt
 * som tonerna i audio.ts, eftersom iOS annars blockerar uppspelning som startas av en timer.
 * Saknas ett klipp hoppas det över tyst, så appen fungerar som förut utan röst.
 */
/** 0,1 s tystnad som WAV. En tom datadel ger ingen färdig uppspelning, så låsningen skulle aldrig slutföras. */
function silentWav(): string {
  const n = 800;
  const bytes = new Uint8Array(44 + n * 2);
  const v = new DataView(bytes.buffer);
  const str = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 16000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, n * 2, true);
  let bin = '';
  bytes.forEach((x) => (bin += String.fromCharCode(x)));
  return 'data:audio/wav;base64,' + btoa(bin);
}
const SILENT_WAV = silentWav();

let el: HTMLAudioElement | null = null;
let primed = false;
let enabled = true;
let available = new Set<string>();
let queue: string[] = [];
let playing = false;

const base = (): string => (typeof import.meta !== 'undefined' ? import.meta.env?.BASE_URL ?? '/' : '/');

export function setVoiceEnabled(on: boolean): void {
  enabled = on;
  if (!on) speak([]);
}

/** Hämtar listan med installerade klipp. Saknas den är rösten helt enkelt av. */
export async function loadVoiceIndex(): Promise<number> {
  try {
    const r = await fetch(`${base()}voice/index.json`, { cache: 'no-cache' });
    if (!r.ok) throw new Error(String(r.status));
    const ids = (await r.json()) as unknown;
    available = new Set(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    available = new Set();
  }
  return available.size;
}

export function voiceClipCount(): number {
  return available.size;
}

/** Anropas direkt i en tryckhändelse. Förbereder ljudelementet tyst. */
export function primeVoice(): void {
  if (typeof Audio === 'undefined') return;
  if (!el) {
    el = new Audio();
    el.preload = 'auto';
    el.setAttribute('playsinline', '');
  }
  if (primed || playing) return;
  const e = el;
  try {
    e.muted = true;
    e.src = SILENT_WAV;
    const unmute = () => {
      e.muted = false;
    };
    const p = e.play();
    if (p) {
      void p
        .then(() => {
          // Rör inte elementet om ett klipp hunnit börja spelas under tiden
          if (e.src === SILENT_WAV) e.pause();
          unmute();
          primed = true;
        })
        .catch(unmute);
    } else {
      unmute();
      primed = true;
    }
  } catch {
    e.muted = false;
  }
}

function next(): void {
  const id = queue.shift();
  if (!id || !el) {
    playing = false;
    return;
  }
  playing = true;
  el.muted = false;
  el.onended = next;
  el.onerror = next;
  el.src = `${base()}voice/${id}.mp3`;
  void el.play().catch(() => next());
}

/** Säger klippen i ordning. Nytt tal ersätter pågående. En tom lista tystar. */
export function speak(ids: string[]): void {
  queue = enabled ? ids.filter((id) => available.has(id)) : [];
  if (!el) return;
  if (!queue.length) {
    if (playing) {
      el.onended = null;
      el.onerror = null;
      el.pause();
      playing = false;
    }
    return;
  }
  next();
}

export function resetVoiceForTests(): void {
  el = null;
  primed = false;
  enabled = true;
  available = new Set();
  queue = [];
  playing = false;
}
