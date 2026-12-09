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
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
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
      await screen.findByRole('heading', { name: 'Не удалось загрузить данные' }, { timeout: 2500 });
      expect(screen.queryByPlaceholderText('Номер группы')).not.toBeInTheDocument();
      expect(screen.getByText(/Отключите VPN или попробуйте другую сеть/)).toBeVisible();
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
    expect(screen.getByRole('heading', { name: 'Не удалось загрузить экзамены' })).toBeVisible();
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
