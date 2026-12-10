import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useCalendarDay } from '../useCalendarDay';

afterEach(() => vi.useRealTimers());

it('переключает день ровно в полночь без фокуса, загрузки и сетевого запроса', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59, 800));
  const { result, unmount } = renderHook(useCalendarDay);
  expect(result.current).toEqual(new Date(2026, 11, 31));
  act(() => vi.advanceTimersByTime(199));
  expect(result.current).toEqual(new Date(2026, 11, 31));
  act(() => vi.advanceTimersByTime(1));
  expect(result.current).toEqual(new Date(2027, 0, 1));
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
