import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import localforage from 'localforage';
import App from '../App';
import { RoutedModalProvider } from '../providers/ModalProvider';
import { useStore } from '../hooks/useStore';

vi.mock('../utils/browserSupport', () => ({
  checkBrowserSupport: async () => ({ ok: true, issues: [] }),
}));
vi.mock('../hooks/useStats', () => ({ useStats: () => undefined }));
vi.mock('../components/AdBanner', () => ({
  AdBanner: ({ placement }: { placement: string }) => <span data-testid={placement} />,
}));

const group = '3439';
const other = '4191';
const januaryLessons = { [group]: [{ d: '1', t: '09:00', s: 'Лекция QA', ds: ['18.12.2026'] }], [other]: [] };
const januaryExams = { [group]: [{ s: 'Теория QA', ds: ['21.01.2027'], tm: '10:00' },
  { s: 'С повреждённой датой', ds: [null, 15], tm: 9 }], [other]: [] };
const header = (name: string) => screen.findByRole('heading', { name, level: 1 });
const at = (year: number, month: number, day: number, hours = 12, minutes = 0) =>
  vi.setSystemTime(new Date(year, month - 1, day, hours, minutes));

function open(path = '/') {
  render(<MemoryRouter initialEntries={[path]}><RoutedModalProvider><App /></RoutedModalProvider></MemoryRouter>);
}

function setGroup(value: string) {
  act(() => useStore.getState().selectGroup(value));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  useStore.setState(useStore.getInitialState());
  useStore.setState({
    _hasHydrated: true, groups: [group, other], selectedGroup: group,
    scheduleGroups: januaryLessons, examsGroups: januaryExams as never,
    studentsGroups: { [group]: [], [other]: [] },
    scheduleUpdatedAt: '2026-12-09T01:04:31Z', examsUpdatedAt: '2026-12-09T01:04:31Z',
  });
  localStorage.setItem('kaist-app-v5', JSON.stringify(JSON.stringify({
    version: 12, state: { groups: [group, other], selectedGroup: group },
  })));
  vi.spyOn(localforage, 'getItem').mockResolvedValue(null);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ hashes: {} }))));
});
afterEach(() => {
  cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers();
});

describe('Экзамены на главной в настоящем приложении', () => {
  it('карточки без недельного календаря; в меню только ссылка на расписание, реклама одна и только на главной', async () => {
    at(2027, 1, 21);
    open();
    await header('Экзамены');
    expect(screen.getByText('Теория QA')).toBeVisible();
    expect(screen.getByText('С повреждённой датой')).toBeVisible();
    expect(screen.queryByRole('button', { name: /сегодняшней дате/ })).toBeNull();
    expect(screen.getAllByTestId('schedule-top')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Открыть меню' }));
    const menu = await screen.findByRole('dialog', { name: 'Меню' });
    expect(within(menu).queryByText(/код для поддержки/i)).toBeNull();
    expect(within(menu).queryByRole('button', { name: 'Экзамены' })).toBeNull();
    fireEvent.click(within(menu).getByRole('button', { name: 'Расписание' }));
    await header('Расписание');
    expect(screen.getByRole('button', { name: /сегодняшней дате/ })).toBeInTheDocument();
    expect(screen.queryByTestId('schedule-top')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    await header('Экзамены');
    expect(screen.getAllByTestId('schedule-top')).toHaveLength(1);
  });

  it('приглушает только целиком прошедшие экзамены и обновляет вид после полуночи', async () => {
    at(2027, 1, 15, 23, 59);
    useStore.setState({
      examsGroups: { [group]: [
        { s: 'Вчера', ds: ['14.01.2027'] },
        { s: 'Сегодня', ds: ['15.01.2027'], tm: '09:40' },
        { s: 'Две даты', ds: ['14.01.2027', '16.01.2027'] },
        { s: 'Следующая дата', ds: ['19.01.2027'] },
        { s: 'Без года', ds: ['31.12'] },
        { s: 'Некорректная дата', ds: ['14.01.2027', '31.02.2027'] },
        { s: 'Без даты' },
      ] },
    });
    open();
    await header('Экзамены');
    const card = (name: string) => screen.getByRole('heading', { name, level: 3 }).closest('article');
    const past = 'exams__item--past';

    expect(card('Вчера')).toHaveClass(past);
    expect(card('Без года')).toHaveClass(past);
    for (const name of ['Сегодня', 'Две даты', 'Следующая дата', 'Некорректная дата', 'Без даты']) {
      expect(card(name)).not.toHaveClass(past);
    }
    expect(within(card('Сегодня')!).getByText('15 января 2027')).toHaveClass('exams__date--today');
    expect(within(card('Две даты')!).getByText('14 января 2027,')).toHaveClass('exams__date--past');

    at(2027, 1, 16, 0, 0);
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(card('Сегодня')).toHaveClass(past);
    expect(card('Две даты')).not.toHaveClass(past);

    at(2027, 1, 17, 0, 0);
    act(() => window.dispatchEvent(new Event('focus')));
    expect(card('Две даты')).toHaveClass(past);
  });

  it('приглушает карточки и на отдельном экране экзаменов после сессии', async () => {
    at(2027, 1, 22);
    open('/exams');
    await header('Экзамены');
    expect(screen.getByText('Теория QA').closest('article')).toHaveClass('exams__item--past');
    expect(screen.getByText('С повреждённой датой').closest('article')).not.toHaveClass('exams__item--past');
  });

  it('реагирует на обе полуночи в открытой вкладке', async () => {
    at(2026, 12, 31, 23, 59);
    open();
    await header('Расписание');
    at(2027, 1, 1, 0, 0);
    act(() => window.dispatchEvent(new Event('focus')));
    await header('Экзамены');
    at(2027, 1, 22, 0, 0);
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    await header('Расписание');
    fireEvent.click(screen.getByRole('button', { name: 'Открыть меню' }));
    const menu = await screen.findByRole('dialog', { name: 'Меню' });
    expect(within(menu).getByRole('button', { name: 'Экзамены' })).toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: 'Расписание' })).toBeNull();
  });

  it('при смене группы без экзаменов не держит активный режим другой группы', async () => {
    at(2027, 1, 7);
    open();
    await header('Экзамены');
    setGroup(other);
    await header('Расписание');
    expect(screen.queryByText('Теория QA')).toBeNull();
    setGroup(group);
    await header('Экзамены');
    expect(screen.getByText('Теория QA')).toBeVisible();
  });

  it.each([
    ['2027-06-04', 'Расписание'], ['2027-06-05', 'Экзамены'],
    ['2027-06-11', 'Экзамены'], ['2027-06-12', 'Расписание'],
  ])('июньский сценарий %s → %s', async (date, title) => {
    const [year, month, day] = date.split('-').map(Number);
    at(year, month, day);
    useStore.setState({
      scheduleGroups: { [group]: [{ t: '09:00', s: 'Последняя пара QA', ds: ['04.06'] }] },
      examsGroups: { [group]: [{ tm: '10:00', s: 'Июньский экзамен QA', ds: ['11.06.2027'] }] },
      scheduleUpdatedAt: '2027-05-30T00:00:00Z',
    });
    open();
    await header(title);
    if (date === '2027-06-04') expect(await screen.findByText('Последняя пара QA')).toBeVisible();
  });

  it('не ломает старую прямую ссылку /exams в сессию', async () => {
    at(2027, 1, 1);
    open('/exams');
    await header('Экзамены');
    expect(screen.getByRole('button', { name: 'Открыть меню' })).toBeInTheDocument();
    expect(screen.getAllByTestId('schedule-top')).toHaveLength(1);
  });

  it('вне сессии /schedule возвращается на главную, прямые ссылки работают штатно', async () => {
    at(2027, 1, 22);
    open('/schedule');
    await header('Расписание');
    fireEvent.click(screen.getByRole('button', { name: 'Открыть меню' }));
    const menu = await screen.findByRole('dialog', { name: 'Меню' });
    fireEvent.click(within(menu).getByRole('button', { name: 'Экзамены' }));
    await header('Экзамены');
    expect(screen.queryByTestId('schedule-top')).toBeNull();
  });
});
