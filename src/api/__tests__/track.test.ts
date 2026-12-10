import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackLaunch } from '../track';
import { setIncidentSink } from '../../utils/diagnostics';

afterEach(() => {
  setIncidentSink();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Диагностика отправки статистики', () => {
  it('классифицирует сетевой сбой как необязательную статистику', async () => {
    const sink = vi.fn();
    setIncidentSink(sink);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('DO NOT REPORT RAW MESSAGE')));
    trackLaunch('auto', []);
    await vi.waitFor(() => expect(sink).toHaveBeenCalledWith(expect.objectContaining({
      code: 'analytics.failed', details: { reason: 'transport' },
    })));
    expect(JSON.stringify(sink.mock.calls)).not.toContain('DO NOT REPORT');
  });

  it('оставляет код ошибочного HTTP-ответа', async () => {
    const sink = vi.fn();
    setIncidentSink(sink);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
    trackLaunch('auto', []);
    await vi.waitFor(() => expect(sink).toHaveBeenCalledWith(expect.objectContaining({
      code: 'analytics.failed', details: { reason: 'http_503' },
    })));
  });
});
