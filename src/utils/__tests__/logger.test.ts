import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { initLogger, flushLogs, resetLoggerForTests } from '../logger';
import { reportIncident } from '../diagnostics';
import { API_BASE } from '../../config';

vi.mock('../deviceId', () => ({ getOrCreateDeviceId: () => 'a1b2c3d4e5f67890' }));

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
function readBody(body?: BodyInit | null): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!(body instanceof Blob)) return reject(new Error('Ожидался Blob в теле запроса'));
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(body);
  });
}
async function sent(index = 0) {
  return JSON.parse(await readBody(fetchMock.mock.calls[index][1].body));
}

describe('Диагностика Monium', () => {
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    window.history.replaceState({}, '', '/?internal=test#/exams?search=secret-term');
    initLogger();
  });

  afterEach(() => {
    resetLoggerForTests();
    window.history.replaceState({}, '', '/');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('сохраняет формат приёмника; фильтрует Monium по коду, маршруту, сборке и причине', async () => {
    reportIncident('bootstrap.blocked', {
      attempt: 2, cache: 'partial', failures: { exams: 'http_503', students: 'transport' },
    });
    await flushLogs();
    expect(fetchMock).toHaveBeenCalledWith(`${API_BASE}/api/logs`, expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ 'X-Device-Id': 'a1b2c3d4e5f67890' }),
    }));
    const [entry] = await sent();
    expect(entry).toMatchObject({ level: 'warn', url: '/exams', group: '', online: true });
    for (const token of ['[kaist:bootstrap.blocked]', 'support=a1b2c3d4e5f67890', 'release=',
      'attempt=2', 'cache=partial', 'exams=http_503', 'students=transport']) {
      expect(entry.msg).toContain(token);
    }
    expect(JSON.stringify(entry)).not.toContain('secret-term');
  });

  it('не передаёт текст исключений, внешние URL и аргументы консоли', async () => {
    const error = new Error('PERSONAL NOTE');
    error.stack = `Error: PERSONAL NOTE\n    at ${location.origin}/assets/index-AsD123.js:32:42\n    at https://example.com/query?pid=456`;
    window.dispatchEvent(new ErrorEvent('error', { error }));
    console.warn('secret query');
    await flushLogs();
    const [globalError, warning] = await sent();
    expect(globalError.msg).toContain('[kaist:app.js_error]');
    expect(globalError.stack).toBe('/assets/index-AsD123.js:32:42');
    expect(warning.msg).toContain('[kaist:console.warn]');
    expect(JSON.stringify([globalError, warning])).not.toMatch(/PERSONAL NOTE|example\.com|pid=|secret query/);
  });

  it('дедуплицирует одинаковые фоновые проблемы, но сохраняет попытки пользователя', async () => {
    reportIncident('refresh.failed', { failures: { hash: 'transport' }, elapsedMs: 200 });
    reportIncident('refresh.failed', { failures: { hash: 'transport' }, elapsedMs: 220 });
    reportIncident('bootstrap.blocked', { attempt: 1 });
    reportIncident('bootstrap.blocked', { attempt: 2 });
    await flushLogs();
    const entries = await sent();
    expect(entries).toHaveLength(3);
    expect(entries[0].cnt).toBe(2);
  });

  it('не теряет сообщение после 503 и повторяет тот же ID', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    reportIncident('storage.write_failed', { operation: 'tasks' });
    await flushLogs();
    await flushLogs();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((await sent(1))[0].id).toBe((await sent())[0].id);
    await flushLogs();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('не отправляет офлайн и возобновляет отправку при online', async () => {
    vi.mocked(Object.getOwnPropertyDescriptor(navigator, 'onLine')!.get!).mockReturnValue(false);
    reportIncident('bootstrap.blocked');
    await flushLogs();
    expect(fetchMock).not.toHaveBeenCalled();
    vi.mocked(Object.getOwnPropertyDescriptor(navigator, 'onLine')!.get!).mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await sent())[0].msg).toContain('[kaist:bootstrap.blocked]');
  });

  it('различает отказ Promise и сбой ресурса сайта', async () => {
    const event = new Event('unhandledrejection');
    Object.defineProperty(event, 'reason', { value: 'private value' });
    window.dispatchEvent(event);
    const image = document.createElement('img');
    image.src = '/images/test.png';
    document.body.append(image);
    image.dispatchEvent(new Event('error'));
    image.remove();
    await flushLogs();
    const entries = await sent();
    expect(entries.map((x: { msg: string }) => x.msg)).toEqual([
      expect.stringContaining('[kaist:app.unhandled_rejection]'),
      expect.stringContaining('resource=image'),
    ]);
    expect(JSON.stringify(entries)).not.toContain('private value');
  });

  it('не отправляет пустой батч', async () => {
    await flushLogs();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
