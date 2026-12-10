import { UAParser } from 'ua-parser-js';
import { API_BASE, APP_VERSION } from '../config';
import { getOrCreateDeviceId } from './deviceId';
import { reportIncident, setIncidentSink, type Incident } from './diagnostics';

const LOG_ENDPOINT = `${API_BASE}/api/logs`;
const PENDING_KEY = 'kaist-log-pending-v1';
const MAX_BATCH_SIZE = 10;
const MAX_PENDING = 30;
const MAX_DELIVERY_ATTEMPTS = 5;
const MAX_AGE_MS = 60 * 60_000;
const FLUSH_INTERVAL_MS = 5_000;
const DEDUPE_WINDOW_MS = 30_000;

interface LogEntry {
  id: string;
  level: 'error' | 'warn';
  msg: string;
  stack: string;
  url: string;
  group: string;
  theme: string;
  device: string;
  browser: string;
  os: string;
  pwa: boolean;
  online: boolean;
  ts: number;
  cnt: number;
}

const originalConsole = { error: console.error, warn: console.warn };
const viewId = Math.random().toString(36).slice(2, 10);
const screens = new Set(['/', '/students', '/teachers', '/exams', '/tasks']);
let queue: LogEntry[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let listeners: AbortController | undefined;
let sending = false;
let attempts = 0;
let retryAllowedAfter = 0;
const recent = new Map<string, { first: number; entry: LogEntry }>();

function persistQueue(pending = queue): void {
  try {
    if (pending.length) sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending.slice(-MAX_PENDING)));
    else sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // Приватный режим: буфер остаётся в памяти вкладки.
  }
}

function restorePending(): void {
  try {
    const entries: unknown = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? '[]');
    if (!Array.isArray(entries)) return;
    queue = entries.filter((entry) =>
      entry && (entry.level === 'warn' || entry.level === 'error') &&
      typeof entry.msg === 'string' && entry.msg.startsWith('[kaist:') &&
      entry.msg.length <= 500 && Date.now() - entry.ts < MAX_AGE_MS
    ).slice(-MAX_PENDING);
  } catch {
    // Повреждённый или недоступный буфер не мешает старту.
  }
}

let cachedEnv: Pick<LogEntry, 'device' | 'browser' | 'os'> | undefined;
function environment() {
  if (!cachedEnv) {
    try {
      const parsed = new UAParser().getResult();
      cachedEnv = {
        device: parsed.device.type ?? 'desktop',
        browser: [parsed.browser.name, parsed.browser.major].filter(Boolean).join(':') || 'unknown',
        os: [parsed.os.name, parsed.os.version?.split('.')[0]].filter(Boolean).join(':') || 'unknown',
      };
    } catch {
      cachedEnv = { device: 'unknown', browser: 'unknown', os: 'unknown' };
    }
  }
  return cachedEnv;
}

function enqueue(event: Incident): void {
  const path = location.hash.slice(1).split(/[?#]/, 1)[0] || '/';
  const screen = screens.has(path) ? path : 'other';
  const pwa = Boolean(window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone);
  const online = navigator.onLine;
  const keyDetails = { ...event.details };
  const attempt = keyDetails.attempt;
  delete keyDetails.attempt;
  delete keyDetails.elapsed_ms;
  const key = JSON.stringify([event.code, screen, online, pwa, keyDetails]);
  const now = Date.now();
  const previous = recent.get(key);
  if (previous && now - previous.first < DEDUPE_WINDOW_MS && attempt === undefined) {
    if (queue.includes(previous.entry)) {
      previous.entry.cnt++;
      persistQueue();
    }
    return;
  }
  const id = getOrCreateDeviceId();
  const context = Object.entries(event.details).map(([field, value]) => `${field}=${value}`).join(' ');
  // Старый приёмник может отбрасывать новые поля: основные ключи идут прямо в msg.
  const msg = `[kaist:${event.code}] support=${id} release=${APP_VERSION} screen=${screen} view=${viewId} ${context} | ${event.label}`.slice(0, 500);
  const entry: LogEntry = {
    id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    level: event.level, msg, stack: event.stack, url: screen, group: '', theme: '',
    ...environment(), pwa, online, ts: now, cnt: 1,
  };
  recent.delete(key);
  recent.set(key, { first: now, entry });
  if (recent.size > 200) recent.delete(recent.keys().next().value!);
  queue = [...queue, entry].slice(-MAX_PENDING);
  persistQueue();
  if (attempts >= MAX_DELIVERY_ATTEMPTS && now >= retryAllowedAfter) attempts = 0;
  if (queue.length >= MAX_BATCH_SIZE && attempts === 0) void flush();
  else schedule();
}

function schedule(): void {
  if (timer || !queue.length || !navigator.onLine || attempts >= MAX_DELIVERY_ATTEMPTS) return;
  timer = setTimeout(() => {
    timer = undefined;
    void flush();
  }, FLUSH_INTERVAL_MS * 2 ** attempts);
}

async function flush(keepalive = false): Promise<void> {
  if (sending || !navigator.onLine || typeof fetch !== 'function') return;
  if (timer) { clearTimeout(timer); timer = undefined; }
  queue = queue.filter((entry) => Date.now() - entry.ts < MAX_AGE_MS);
  if (!queue.length) { persistQueue(); return; }
  sending = true;
  const batch = queue.slice(0, MAX_BATCH_SIZE);
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(LOG_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Device-Id': getOrCreateDeviceId() },
      body: new Blob([JSON.stringify(batch)], { type: 'application/json' }),
      signal: controller.signal,
      keepalive,
      cache: 'no-store',
      credentials: 'omit',
    });
    if (!res.ok && (res.status >= 500 || res.status === 408 || res.status === 429 || !res.status)) {
      attempts++;
    } else {
      const delivered = new Set(batch.map(({ id }) => id));
      queue = queue.filter(({ id }) => !delivered.has(id));
      attempts = 0;
    }
  } catch {
    attempts++;
  } finally {
    clearTimeout(deadline);
    sending = false;
    if (attempts >= MAX_DELIVERY_ATTEMPTS) retryAllowedAfter = Date.now() + 180_000;
    persistQueue();
    schedule();
  }
}

function captureResource(target: EventTarget | null): void {
  if (!(target instanceof Element)) return;
  const rawUrl = target.getAttribute('src') ?? target.getAttribute('href');
  if (!rawUrl) return;
  try {
    if (new URL(rawUrl, location.href).origin !== location.origin) return;
  } catch { return; }
  const resource = target.tagName === 'SCRIPT' ? 'script' :
    target.tagName === 'IMG' ? 'image' : target.tagName === 'LINK' ? 'stylesheet' : 'other';
  reportIncident('app.resource_failed', { resource });
}

export function initLogger(): void {
  if (listeners) return;
  listeners = new AbortController();
  const { signal } = listeners;
  restorePending();
  setIncidentSink(enqueue);
  console.error = (...args) => {
    originalConsole.error.apply(console, args);
    reportIncident('console.error', { error: args.find((item) => item instanceof Error) });
  };
  console.warn = (...args) => {
    originalConsole.warn.apply(console, args);
    reportIncident('console.warn', { error: args.find((item) => item instanceof Error) });
  };
  window.addEventListener('error', (event: Event) => {
    if (event instanceof ErrorEvent) reportIncident('app.js_error', { error: event.error });
    else captureResource(event.target);
  }, { signal, capture: true });
  window.addEventListener('unhandledrejection', (event) => {
    reportIncident('app.unhandled_rejection', { error: event.reason });
  }, { signal });
  window.addEventListener('online', () => { attempts = 0; void flush(); }, { signal });
  window.addEventListener('pagehide', () => void flush(true), { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush(true);
    else if (attempts >= MAX_DELIVERY_ATTEMPTS && Date.now() >= retryAllowedAfter) {
      attempts = 0;
      void flush();
    }
  }, { signal });
  schedule();
}

export function flushLogs(): Promise<void> { return flush(); }

export function resetLoggerForTests(): void {
  listeners?.abort();
  listeners = undefined;
  setIncidentSink();
  console.error = originalConsole.error;
  console.warn = originalConsole.warn;
  queue = [];
  recent.clear();
  attempts = 0;
  retryAllowedAfter = 0;
  if (timer) clearTimeout(timer);
  timer = undefined;
  persistQueue();
}
