import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TeacherDayList } from '../TeacherDayList';
import TeacherModal from '../../../modals/TeacherModal';

const virtual = vi.hoisted(() => ({
  count: 0,
  measure: vi.fn(),
  scrollToIndex: vi.fn(),
  getTotalSize: () => virtual.count * 320,
  getVirtualItems: () => Array.from({ length: virtual.count }, (_, index) => ({
    index, key: index, size: 320, start: index * 320,
  })),
}));
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => { virtual.count = count; return virtual; },
}));
vi.mock('../../../hooks/useStore', () => ({
  useStore: (select: (state: object) => unknown) => select({
    scheduleGroups: {}, scheduleLoading: false, scheduleError: false,
  }),
}));

const activeDate = (container: HTMLElement) => container.querySelector('.day_list__item__active .day_list__item__date')?.textContent;
const prev = () => screen.getByRole('button', { name: 'Предыдущая неделя' });
const next = () => screen.getByRole('button', { name: 'Следующая неделя' });
const date = (y: number, m: number, d: number) => new Date(y, m - 1, d);
function Calendar({ today, initial = today }: { today: Date; initial?: Date }) {
  const [selected, setSelected] = useState(initial);
  return <TeacherDayList today={today} selectedDate={selected} setSelectedDate={setSelected} isBusyDay={() => false} />;
}

beforeEach(() => {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    matches: true, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); virtual.scrollToIndex.mockClear(); });

describe('Календарь преподавателя на границе года', () => {
  it('1 января открывает первую неполную неделю весеннего семестра', () => {
    const { container } = render(<Calendar today={date(2027, 1, 1)} />);
    expect(activeDate(container)).toBe('0101');
    expect(virtual.scrollToIndex).toHaveBeenCalledWith(0, { align: 'start' });
    expect(prev()).toBeDisabled(); expect(next()).toBeEnabled();
    expect([...container.querySelectorAll('.day_list__item__date')].some((el) => el.textContent === '3105')).toBe(true);
    expect([...container.querySelectorAll('.day_list__item__date')].every((el) => !el.textContent?.endsWith('09'))).toBe(true);
    fireEvent.click(next()); expect(activeDate(container)).toBe('0801');
    fireEvent.click(prev()); expect(activeDate(container)).toBe('0101');
    expect(prev()).toBeDisabled();
  });

  it('переход к неполной первой неделе не выбирает декабрь', () => {
    const { container } = render(<Calendar today={date(2027, 1, 4)} />);
    fireEvent.click(prev()); expect(activeDate(container)).toBe('0101'); expect(prev()).toBeDisabled();
  });

  it('переход к неполной последней неделе не выбирает июнь', () => {
    const { container } = render(<Calendar today={date(2027, 5, 28)} />);
    fireEvent.click(next()); expect(activeDate(container)).toBe('3105'); expect(next()).toBeDisabled();
  });

  it('31 декабря сохраняет осенний календарь и не выходит в январь стрелкой', () => {
    const { container } = render(<Calendar today={date(2026, 12, 31)} />);
    expect(activeDate(container)).toBe('3112'); expect(next()).toBeDisabled();
    expect(virtual.scrollToIndex).toHaveBeenCalled();
  });

  it('открытая модалка переходит с 31 декабря на 1 января без перезагрузки', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59, 800));
    const { container } = render(<TeacherModal teacher="ИВАНОВ И.И." />);
    expect(activeDate(container)).toBe('3112');
    act(() => vi.advanceTimersByTime(200));
    expect(activeDate(container)).toBe('0101'); expect(prev()).toBeDisabled();
  });

  it('сохраняет выбранный будущий день при смене дня внутри семестра', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2027, 0, 1, 23, 59, 59, 800));
    const { container } = render(<TeacherModal teacher="ИВАНОВ И.И." />);
    fireEvent.click(next()); expect(activeDate(container)).toBe('0801');
    act(() => vi.advanceTimersByTime(200)); expect(activeDate(container)).toBe('0801');
  });
});
