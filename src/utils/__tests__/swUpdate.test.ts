import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_VERSION } from '../../config';

const { registerSW } = vi.hoisted(() => ({ registerSW: vi.fn() }));
vi.mock('virtual:pwa-register', () => ({ registerSW }));
vi.mock('../../config', () => ({ APP_VERSION: 'qa-build' }));

const VERSION_KEY = 'kaist-app-version';

describe('checkAndApplyUpdates', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    registerSW.mockReset();
    registerSW.mockReturnValue(vi.fn());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('пускает приложение дальше при запрете localStorage', async () => {
    const workers = new EventTarget();
    Object.defineProperty(workers, 'controller', { value: null });
    vi.stubGlobal('navigator', { serviceWorker: workers });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('storage denied in QA', 'SecurityError');
    });

    const promise = (await import('../swUpdate')).checkAndApplyUpdates();
    await vi.advanceTimersByTimeAsync(2500);
    await expect(promise).resolves.toBeUndefined();
    expect(registerSW).toHaveBeenCalledOnce();
  });

  it('записывает версию уже загруженной сборки, не полагаясь на старую метку', async () => {
    const workers = new EventTarget();
    Object.defineProperty(workers, 'controller', { value: null });
    vi.stubGlobal('navigator', { serviceWorker: workers });
    localStorage.setItem(VERSION_KEY, 'old');
    localStorage.setItem('kaist-force-reload-flag', 'true');

    const promise = (await import('../swUpdate')).checkAndApplyUpdates();
    registerSW.mock.calls[0][0].onOfflineReady();
    await expect(promise).resolves.toBeUndefined();
    expect(localStorage.getItem(VERSION_KEY)).toBe(APP_VERSION);
    expect(localStorage.getItem('kaist-force-reload-flag')).toBeNull();
  });
});
