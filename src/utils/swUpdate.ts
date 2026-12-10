import { registerSW } from 'virtual:pwa-register';
import { APP_VERSION } from '../config';
import { reportIncident } from './diagnostics';

const VERSION_KEY = 'kaist-app-version';
const LEGACY_RELOAD_FLAG_KEY = 'kaist-force-reload-flag';
const FALLBACK_KEY = 'kaist-sw-reload-attempt';
const UPDATE_CHECK_MS = 2500;
const WAITING_WORKER_MS = 4000;

function rememberRunningVersion() {
  try {
    localStorage.setItem(VERSION_KEY, APP_VERSION);
    localStorage.removeItem(LEGACY_RELOAD_FLAG_KEY);
  } catch (error) {
    reportIncident('storage.write_failed', { operation: 'version_stamp', error });
    // Недоступное хранилище не должно блокировать экран диагностики.
  }
}

/** Аварийный перезапуск, только если действительно найден ожидающий новый SW. */
function reloadForWaitingWorker(): boolean {
  try {
    if (sessionStorage.getItem(FALLBACK_KEY) === APP_VERSION) return false;
    sessionStorage.setItem(FALLBACK_KEY, APP_VERSION);
  } catch (error) {
    reportIncident('storage.write_failed', { operation: 'activate', error });
    // Если невозможно поставить защиту, не перезапускаем автоматически.
    return false;
  }

  const url = new URL(window.location.href);
  url.searchParams.set('v', APP_VERSION);
  url.searchParams.set('t', Date.now().toString());
  window.location.replace(url.toString());
  return true;
}

/**
 * Приложение может запускаться до завершения обновления SW. Перезагружаем его
 * при фактической смене воркера, а не при несовпадении метки с прошлым запуском.
 */
export const checkAndApplyUpdates = (): Promise<void> => {
  if (APP_VERSION === 'dev') return Promise.resolve();

  let workers: ServiceWorkerContainer | undefined;
  try {
    workers = navigator.serviceWorker;
  } catch (error) {
    reportIncident('pwa.register_failed', { operation: 'register', error });
  }
  if (!workers) return Promise.resolve();

  rememberRunningVersion();
  const serviceWorker = workers;

  return new Promise((resolve) => {
    let controllingWorker = serviceWorker.controller;
    let registration: ServiceWorkerRegistration | undefined;
    let reloading = false;
    let waitingTimer: ReturnType<typeof setTimeout> | undefined;
    const timeout = setTimeout(resolve, UPDATE_CHECK_MS);

    const settle = () => {
      clearTimeout(timeout);
      resolve();
    };
    const cleanup = () => {
      clearTimeout(waitingTimer);
      serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
    const reloadOnce = () => {
      if (reloading) return;
      reloading = true;
      cleanup();
      window.location.reload();
    };
    const onControllerChange = () => {
      const current = serviceWorker.controller;
      if (!current || current === controllingWorker) return;
      const isUpdate = controllingWorker !== null;
      controllingWorker = current;
      if (isUpdate) reloadOnce();
    };
    const retryWaitingWorker = (timedOut: boolean) => {
      if (reloading || !registration?.waiting) return;
      if (timedOut) reportIncident('pwa.update_timeout', { operation: 'activate', elapsedMs: WAITING_WORKER_MS });
      if (reloadForWaitingWorker()) {
        reloading = true;
        cleanup();
      }
    };
    const onRegisterError = (error: unknown) => {
      reportIncident('pwa.register_failed', { operation: 'register', error });
      cleanup();
      settle();
    };

    // clientsClaim может сменить контроллер и без события Workbox waiting.
    serviceWorker.addEventListener('controllerchange', onControllerChange);
    try {
      const updateSW = registerSW({
        immediate: true,
        onNeedReload: reloadOnce,
        onNeedRefresh() {
          clearTimeout(waitingTimer);
          waitingTimer = setTimeout(() => retryWaitingWorker(true), WAITING_WORKER_MS);
          void updateSW().catch((error: unknown) => {
            reportIncident('pwa.update_failed', { operation: 'activate', error });
            retryWaitingWorker(false);
          });
        },
        onOfflineReady: settle,
        onRegisteredSW(_, currentRegistration) {
          registration = currentRegistration;
          void registration?.update().catch((error: unknown) => {
            reportIncident('pwa.update_failed', { operation: 'check_update', error });
            settle();
          });
        },
        onRegisterError,
      });
    } catch (error) {
      onRegisterError(error);
    }
  });
};
