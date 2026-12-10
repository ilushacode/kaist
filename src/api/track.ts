import { reportIncident } from '../utils/diagnostics';
import { API_BASE, TRACK_TIMEOUT_MS } from '../config';
import { getOrCreateDeviceId } from '../utils/deviceId';
import type { Theme } from '../types';

const TRACK_PATH = '/api/track';

type ApiTheme = 'light' | 'dark' | 'system';

const toApiTheme = (theme: Theme): ApiTheme => {
  if (theme === 'light' || theme === 'dark') return theme;
  return 'system';
};

export interface TrackPayload {
  deviceId: string;
  theme: ApiTheme;
  groups: string[];
}

/**
 * Отправляет статистику на сервер. Fire-and-forget:
 * не бросает ошибок наружу и не блокирует UI.
 */
export const trackLaunch = (theme: Theme, groups: string[]): void => {
  if (typeof fetch === 'undefined') {
    reportIncident('analytics.failed', { reason: 'transport' });
    return;
  }

  let payload: TrackPayload;
  try {
    payload = {
      deviceId: getOrCreateDeviceId(),
      theme: toApiTheme(theme),
      groups: Array.isArray(groups) ? groups.filter(Boolean) : [],
    };
  } catch (err) {
    reportIncident('analytics.failed', { reason: 'unexpected', error: err });
    return;
  }

  const url = `${API_BASE}${TRACK_PATH}`;

  console.debug('[track] POST');

  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), TRACK_TIMEOUT_MS)
    : null;

  try {
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
      credentials: 'omit',
      signal: controller?.signal,
    })
      .then((res) => {
        if (res.ok) console.debug('[track] response', res.status);
        else reportIncident('analytics.failed', { reason: `http_${res.status}` });
        // Тело не нужно — освобождаем ресурсы.
        if (res.body) {
          res.body.cancel?.().catch(() => {});
        }
      })
      .catch(() => {
        // Отправка статистики не мешает пользователю; сеть может быть недоступна.
        reportIncident('analytics.failed', { reason: controller?.signal.aborted ? 'timeout' : 'transport' });
      })
      .finally(() => {
        if (timer) clearTimeout(timer);
      });
  } catch (err) {
    if (timer) clearTimeout(timer);
    reportIncident('analytics.failed', { reason: 'unexpected', error: err });
  }
};