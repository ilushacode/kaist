import { useEffect, useState } from 'react';
import { compareDay, shiftDate, startOfDay } from '../utils/date';

// Текущий день обновляется в полночь и после возврата в уснувшую вкладку.
export function useCalendarDay(): Date {
  const [today, setToday] = useState(() => startOfDay(new Date()));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      const now = new Date();
      const next = startOfDay(now);
      setToday((old) => compareDay(old, next) === 0 ? old : next);
      timer = setTimeout(refresh, Math.max(1, shiftDate(next, 1).getTime() - now.getTime()));
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return today;
}
