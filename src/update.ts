/**
 * Uppdateringar av appen. Service workern tar över direkt när en ny version har hämtats, men sidan laddas
 * aldrig om av sig själv: ett pass eller en timer ska inte kunna avbrytas. I stället visas "Ny version finns"
 * på startsidan och i Inställningar, och användaren laddar om när det passar.
 */
declare const __APP_COMMIT__: string;
declare const __APP_BUILT__: string;

export const APP_COMMIT: string = typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : 'test';
export const APP_BUILT: string = typeof __APP_BUILT__ === 'string' ? __APP_BUILT__ : '';

const builtFmt = new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** T.ex. "23 dec. 2026 18:05 · 52799c3" */
export function versionText(): string {
  const d = APP_BUILT ? new Date(APP_BUILT) : null;
  return `${d && !Number.isNaN(d.getTime()) ? builtFmt.format(d) : 'okänd tid'} · ${APP_COMMIT}`;
}

let ready = false;
let reg: ServiceWorkerRegistration | undefined;
const listeners = new Set<() => void>();
let lastCheck = 0;

export const updateReady = (): boolean => ready;

export function onUpdateChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function markReady(): void {
  if (ready) return;
  ready = true;
  listeners.forEach((fn) => fn());
}

export function registerUpdates(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  // Fanns det redan en service worker när sidan laddades är ett byte en uppdatering, annars första installationen
  let had = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (had) markReady();
    had = true;
  });
  const start = () => {
    sw.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .then((r) => {
        reg = r;
      })
      .catch(() => undefined);
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
  // En hemskärmsapp kan ligga öppen i dagar. Fråga efter ny version när den tas fram igen, högst en gång i timmen.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !reg || Date.now() - lastCheck < 3600_000) return;
    lastCheck = Date.now();
    void reg.update().catch(() => undefined);
  });
}

export type CheckResult = 'ready' | 'current' | 'offline' | 'unsupported';

/** Frågar servern efter en ny version och väntar tills den i så fall är installerad */
export async function checkForUpdate(timeoutMs = 20000): Promise<CheckResult> {
  if (ready) return 'ready';
  if (!reg) return 'unsupported';
  lastCheck = Date.now();
  try {
    await reg.update();
  } catch {
    return 'offline';
  }
  if (ready) return 'ready';
  if (!reg.installing && !reg.waiting) return 'current';
  return new Promise<CheckResult>((resolve) => {
    const off = onUpdateChange(() => {
      clearTimeout(t);
      off();
      resolve('ready');
    });
    const t = setTimeout(() => {
      off();
      resolve(ready ? 'ready' : 'current');
    }, timeoutMs);
  });
}

export function applyUpdate(): void {
  window.location.reload();
}
