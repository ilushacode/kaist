import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackLaunch } from '../track';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Диагностика отправки статистики', () => {
  it('сетевой сбой не отправляется как предупреждение', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    trackLaunch('auto', []);
    await vi.waitFor(() => expect(debug).toHaveBeenCalledWith('[track] transport unavailable'));
    expect(warn).not.toHaveBeenCalled();
  });

  it('оставляет код ошибочного HTTP-ответа', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
    vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    trackLaunch('auto', []);
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith('[track] HTTP 503'));
  });
});
