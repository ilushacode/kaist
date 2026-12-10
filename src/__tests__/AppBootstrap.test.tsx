import { setIncidentSink } from '../utils/diagnostics';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import localforage from 'localforage';
import App from '../App';
import { ModalProvider } from '../providers/ModalProvider';
import { useStore } from '../hooks/useStore';

vi.mock('../utils/browserSupport', () => ({
  checkBrowserSupport: async () => ({ ok: true, issues: [] }),
}));
vi.mock('../hooks/useStats', () => ({ useStats: () => undefined }));

const valid = {
  schedule: { groups: { '3439': [] } },
  exams: { groups: { '3439': [] } },
  students: { students: { '3439': [] } },
};
type Section = keyof typeof valid;
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status });
const fetchMock = vi.fn<(url: string) => Promise<Response>>();

function open(path = '/') {
  render(<MemoryRouter initialEntries={[path]}><ModalProvider><App /></ModalProvider></MemoryRouter>);
}

beforeEach(() => {
  useStore.setState(useStore.getInitialState());
  useStore.setState({ _hasHydrated: true });
  vi.spyOn(localforage, 'getItem').mockResolvedValue(null);
  vi.spyOn(localforage, 'setItem').mockResolvedValue(null);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  setIncidentSink();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  setIncidentSink();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Вход в КАИСТ', () => {
  it.each<Section>(['schedule', 'exams', 'students'])(
    'без %s не открывает поиск группы; повторная попытка догружает недостающее',
    async (missing) => {
      let fail = true;
      fetchMock.mockImplementation(async (url) => {
        const section = url.split('/').pop() as Section;
        if (!(section in valid)) return json({ hashes: {} }, 503);
        if (section === missing && fail) {
          if (missing === 'schedule') return json({ groups: {} });
          if (missing === 'exams') throw new TypeError('Failed to fetch');
          return json({ students: { '3439': 'invalid' } });
        }
        return json(valid[section]);
      });

      open();
      expect(screen.queryByText('Привет!')).not.toBeInTheDocument();
      await screen.findByRole('heading', { name: 'Данные не загрузились' }, { timeout: 2500 });
      expect(screen.queryByPlaceholderText('Номер группы')).not.toBeInTheDocument();
      expect(screen.getByText(/Попробуйте без VPN или в другой сети/)).toBeVisible();
      expect(screen.queryByText('Установите приложение')).not.toBeInTheDocument();

      fail = false;
      fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
      await screen.findByRole('button', { name: 'Поехали!' });
      fireEvent.click(screen.getByRole('button', { name: 'Поехали!' }));
      const group = screen.getByPlaceholderText('Номер группы');
      fireEvent.change(group, { target: { value: '3439' } });
      expect(screen.getByRole('button', { name: '3439' })).toBeInTheDocument();

      const requestedSections = fetchMock.mock.calls
        .map(([url]) => url)
        .filter((url) => url.includes('/data/'))
        .map((url) => url.split('/').pop());
      expect(requestedSections.sort()).toEqual([...Object.keys(valid), missing].sort());
    },
  );

  it('не показывает даже сохранённый раздел по прямой ссылке, пока третий файл загружается', async () => {
    useStore.setState({ groups: ['3439'], selectedGroup: '3439' });
    let finishStudents: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => { finishStudents = resolve; });
    fetchMock.mockImplementation(async (url) => {
      if (url.endsWith('/students')) return pending;
      if (url.endsWith('/schedule')) return json(valid.schedule);
      if (url.endsWith('/exams')) return json(valid.exams);
      return json({ hashes: {} });
    });
    open('/exams');
    await screen.findByText('KAIST');
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1100)); });
    expect(screen.queryByText('Экзаменов пока нет')).not.toBeInTheDocument();
    await act(async () => { finishStudents(json(valid.students)); });
    expect(await screen.findByText('Экзаменов пока нет')).toBeVisible();
  });

  it('не показывает плашку установки поверх ошибки и возвращает её после повтора', async () => {
    useStore.setState({ groups: ['3439'], selectedGroup: '3439' });
    vi.mocked(localforage.getItem).mockImplementation(async () => ({
      groups: { '3439': [] },
      contentHash: 'cached',
      updatedAt: null,
    }));
    fetchMock.mockResolvedValue(json({ hashes: {} }));
    open('/exams');

    await screen.findByText('Установите приложение', {}, { timeout: 2500 });
    act(() => useStore.setState({ examsError: true }));
    expect(screen.getByRole('heading', { name: 'Экзамены не загрузились' })).toBeVisible();
    expect(screen.queryByText('Установите приложение')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Экзаменов пока нет')).toBeVisible();
    expect(await screen.findByText('Установите приложение')).toBeInTheDocument();
  });

  it('открывает сохранённый раздел с полным кэшем даже без интернета', async () => {
    useStore.setState({ groups: ['3439'], selectedGroup: '3439' });
    vi.mocked(localforage.getItem).mockImplementation(async () => ({
      groups: { '3439': [] },
      contentHash: 'cached',
      updatedAt: null,
    }));
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    open('/exams');
    expect(await screen.findByText('Экзаменов пока нет', {}, { timeout: 2500 })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => url.includes('/data/'))).toBe(false);
  });
});

describe('Предзагрузка данных КАИСТ', () => {
  const snapshot = (group: string, hash = 'old') => ({
    groups: { [group]: [] }, contentHash: hash, updatedAt: null,
  });

  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => { resolve = done; });
    return { promise, resolve };
  }

  it('первый вход ждёт дольше старого дедлайна и открывается после успешного ответа', async () => {
    vi.useFakeTimers();
    const delayed = deferred<Response>();
    try {
      fetchMock.mockImplementation(async (url) => {
        if (url.endsWith('/students')) return delayed.promise;
        return json(url.endsWith('/schedule') ? valid.schedule : valid.exams);
      });
      open();
      await act(async () => { await vi.advanceTimersByTimeAsync(35_000); });
      expect(screen.getByRole('status', { name: 'Загружаем КАИСТ' })).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Поехали!' })).not.toBeInTheDocument();

      await act(async () => { delayed.resolve(json(valid.students)); });
      expect(screen.getByRole('button', { name: 'Поехали!' })).toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  });

  it('отличает сетевой таймаут после ожидания, и кнопка повторяет только недостающий файл', async () => {
    vi.useFakeTimers();
    let fail = true;
    try {
      fetchMock.mockImplementation(async (url) => {
        if (url.endsWith('/schedule')) return json(valid.schedule);
        if (url.endsWith('/exams')) return json(valid.exams);
        if (url.endsWith('/api/hash')) return json({ hashes: {} });
        return json(valid.students);
      });
      // Эмулируем AbortError браузера при чтении тела уже полученного ответа.
      vi.stubGlobal('fetch', (url: string, options: { signal: AbortSignal }) => {
        const response = fetchMock(url);
        if (!fail || !url.endsWith('/students')) return response;
        return response.then(() => ({
          ok: true, headers: new Headers(),
          arrayBuffer: () => new Promise<never>((_, reject) => {
            options.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
          }),
        }));
      });
      open();
      await act(async () => { await vi.advanceTimersByTimeAsync(59_000); });
      expect(screen.getByRole('status', { name: 'Загружаем КАИСТ' })).toBeVisible();
      await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
      expect(screen.getByRole('heading', { name: 'Загрузка заняла слишком много времени' })).toBeVisible();
      expect(screen.queryByText('Установите приложение')).not.toBeInTheDocument();

      fail = false;
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Повторить' })); });
      expect(screen.getByRole('button', { name: 'Поехали!' })).toBeInTheDocument();
      expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/schedule'))).toHaveLength(1);
      expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/students'))).toHaveLength(2);
    } finally { vi.useRealTimers(); }
  });

  it('с неполным кэшем ждёт недостающие данные, не дожидаясь хэшей', async () => {
    useStore.setState({ groups: ['3439'], selectedGroup: '3439' });
    vi.mocked(localforage.getItem).mockImplementation(async (key) =>
      key === 'kaist-schedule-cache' ? snapshot('3439') : null
    );
    const delayed = deferred<Response>();
    const hash = deferred<Response>();
    fetchMock.mockImplementation(async (url) => {
      if (url.endsWith('/api/hash')) return hash.promise;
      if (url.endsWith('/exams')) return json(valid.exams);
      if (url.endsWith('/students')) return delayed.promise;
      throw new Error('unexpected path');
    });

    open('/exams');
    expect(await screen.findByRole('status', { name: 'Загружаем КАИСТ' })).toBeVisible();
    await act(async () => {});
    expect(screen.queryByText('Экзаменов пока нет')).not.toBeInTheDocument();
    expect(screen.queryByText('Установите приложение')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/students'))).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/schedule'))).toBe(false);

    await act(async () => { delayed.resolve(json(valid.students)); });
    expect(await screen.findByText('Экзаменов пока нет')).toBeVisible();
    expect(await screen.findByText('Установите приложение')).toBeInTheDocument();
    await act(async () => { hash.resolve(json({ hashes: { schedule: 'old' } })); });
    expect(localforage.setItem).toHaveBeenCalledWith(
      'kaist-students-cache-next-v1', expect.objectContaining({ groups: valid.students.students }),
    );
  });

  it('держит открытый снимок прежним, а на новом входе читает обновление без чтения старого файла', async () => {
    const disk = new Map([
      ['kaist-schedule-cache', snapshot('3439')],
      ['kaist-exams-cache', snapshot('3439')],
      ['kaist-students-cache', snapshot('3439')],
    ]);
    vi.mocked(localforage.getItem).mockImplementation(async (key) => disk.get(key) ?? null);
    vi.mocked(localforage.setItem).mockImplementation(async (key, value) => {
      disk.set(key, value as ReturnType<typeof snapshot>);
      return value;
    });
    useStore.setState({ groups: ['3439'], selectedGroup: '3439' });
    const slow = deferred<Response>();
    fetchMock.mockImplementation(async (url) =>
      url.endsWith('/api/hash')
        ? json({ hashes: { schedule: 'new', exams: 'old', students: 'old' } })
        : slow.promise
    );

    open('/exams');
    expect(await screen.findByText('Экзаменов пока нет')).toBeVisible();
    expect(useStore.getState().scheduleHash).toBe('old');
    await act(async () => {
      slow.resolve(json({ groups: { '3439': [], '4191': [] }, meta: { contentHash: 'different-json-hash' } }));
    });
    expect(useStore.getState().scheduleHash).toBe('old');
    expect(Object.keys(useStore.getState().scheduleGroups)).toEqual(['3439']);
    expect(disk.get('kaist-schedule-cache-next-v1')?.contentHash).toBe('new');

    cleanup();
    useStore.setState(useStore.getInitialState());
    useStore.setState({ _hasHydrated: true, groups: ['3439'], selectedGroup: '3439' });
    vi.mocked(localforage.getItem).mockClear();
    fetchMock.mockClear();
    open('/exams');
    await screen.findByText('Экзаменов пока нет');
    expect(useStore.getState().scheduleHash).toBe('new');
    expect(Object.keys(useStore.getState().scheduleGroups)).toEqual(['3439', '4191']);
    expect(localforage.getItem).not.toHaveBeenCalledWith('kaist-schedule-cache');
    expect(fetchMock.mock.calls.filter(([url]) => url.includes('/data/'))).toHaveLength(0);
  });

  it('не заменяет доступный локальный снимок пустым ответом на фоновое обновление', async () => {
    useStore.setState({ groups: ['3439'], selectedGroup: '3439' });
    vi.mocked(localforage.getItem).mockImplementation(async () => snapshot('3439'));
    fetchMock.mockImplementation(async (url) =>
      url.endsWith('/api/hash') ? json({ hashes: { exams: 'new' } }) : json({ groups: {} })
    );
    open('/exams');
    expect(await screen.findByText('Экзаменов пока нет')).toBeVisible();
    expect(useStore.getState().examsHash).toBe('old');
    expect(useStore.getState().examsError).toBe(false);
    expect(localforage.setItem).not.toHaveBeenCalled();
  });
});

describe('Диагностика загрузки КАИСТ', () => {
  const collect = () => {
    const sink = vi.fn();
    setIncidentSink(sink);
    return sink;
  };
  const warmCache = () => {
    useStore.setState({ groups: ['3439'], selectedGroup: '3439' });
    vi.mocked(localforage.getItem).mockImplementation(async () => ({
      groups: { '3439': [] }, contentHash: 'old', updatedAt: null,
    }));
  };

  it('объединяет сбои входа в одно сообщение без сырого ответа', async () => {
    const events = collect();
    fetchMock.mockImplementation(async (url) => {
      if (url.endsWith('/schedule')) throw new TypeError('arbitrary transport detail');
      if (url.endsWith('/exams')) return json({}, 503);
      return new Response('private-invalid-data');
    });
    open();
    await screen.findByRole('heading', { name: 'Данные не загрузились' });
    expect(events).toHaveBeenCalledTimes(1);
    expect(events).toHaveBeenCalledWith(expect.objectContaining({
      code: 'bootstrap.blocked',
      details: expect.objectContaining({ schedule: 'transport', exams: 'http_503',
        students: 'invalid_payload', attempt: 1, cache: 'none' }),
    }));
    expect(JSON.stringify(events.mock.calls)).not.toContain('private-invalid-data');
  });

  it('отмечает сбой хэша отдельно от входа при полном кэше', async () => {
    const events = collect();
    warmCache();
    fetchMock.mockRejectedValue(new TypeError('Load failed'));
    open('/exams');
    await screen.findByText('Экзаменов пока нет');
    expect(events).toHaveBeenCalledTimes(1);
    expect(events).toHaveBeenCalledWith(expect.objectContaining({ code: 'refresh.failed',
      details: expect.objectContaining({ hash: 'transport', cache: 'full' }) }));
    expect(fetchMock.mock.calls.filter(([url]) => url.includes('/data/'))).toHaveLength(0);
  });

  it('не смешивает фоновую ошибку ответа сервера с блокировкой входа', async () => {
    const events = collect();
    warmCache();
    fetchMock.mockImplementation(async (url) => {
      if (url.endsWith('/api/hash')) return json({ hashes: { schedule: 'new', exams: 'new' } });
      if (url.endsWith('/schedule')) throw new TypeError('Load failed');
      return json({}, 503);
    });
    open('/exams');
    await screen.findByText('Экзаменов пока нет');
    expect(events).toHaveBeenCalledTimes(1);
    expect(events).toHaveBeenCalledWith(expect.objectContaining({ code: 'refresh.failed',
      details: expect.objectContaining({ exams: 'http_503', schedule: 'transport', cache: 'full' }) }));
    expect(useStore.getState().examsError).toBe(false);
  });
});
