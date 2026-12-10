import { describe, expect, it } from 'vitest';
import { getExamSessions, isExamHomeDay } from '../examSession';

const calendar = (value: string) => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
};

describe('Главная во время сессии', () => {
  const january = getExamSessions([{ ds: ['21.01.2027', '11.01.2027'] }, { ds: ['21.01.2027'] }]);
  it.each([
    ['2026-12-31', false], ['2027-01-01', true], ['2027-01-10', true],
    ['2027-01-21', true], ['2027-01-22', false], ['2028-01-11', false],
  ])('январская сессия: %s → %s', (date, active) => {
    expect(isExamHomeDay(calendar(date), january)).toBe(active);
  });

  it.each([
    ['2027-05-31', false], ['2027-06-01', false], ['2027-06-04', false],
    ['2027-06-05', true], ['2027-06-11', true], ['2027-06-12', false],
  ])('явная последняя пара 4 июня: %s → %s', (date, active) => {
    const sessions = getExamSessions([{ ds: ['11.06.2027'] }],
      [{ ds: ['03.06', '04.06', '29.05'] }], '2027-05-31T12:00:00Z', '2027-05-31T12:00:00Z');
    expect(isExamHomeDay(calendar(date), sessions)).toBe(active);
  });

  it('без пар в месяце открывается с первого числа; даты вчерашнего семестра не мешают', () => {
    const sessions = getExamSessions([{ ds: '11.06.2027' }],
      [{ ds: ['31.05.2027'] }, { d: '1', ds: ['чет'] }, { d: '2' }]);
    expect(isExamHomeDay(calendar('2027-06-01'), sessions)).toBe(true);
  });

  it('сохраняет расписание, когда последняя пара и последний экзамен в один день', () => {
    expect(getExamSessions([{ ds: ['08.06.2027'] }], [{ ds: ['08.06.2027'] }])).toEqual([]);
  });

  it('не прерывает сессию на границе года и разделяет сессии с пустыми месяцами между ними', () => {
    const sessions = getExamSessions([{ ds: ['12.01.2027', '26.12.2026', '11.06.2027'] }]);
    expect(isExamHomeDay(calendar('2026-12-01'), sessions)).toBe(true);
    expect(isExamHomeDay(calendar('2027-01-01'), sessions)).toBe(true);
    expect(isExamHomeDay(calendar('2027-01-13'), sessions)).toBe(false);
    expect(isExamHomeDay(calendar('2027-05-01'), sessions)).toBe(false);
    expect(isExamHomeDay(calendar('2027-06-01'), sessions)).toBe(true);
  });

  it('не выдаёт прошлогодний кэш за новую сессию при датах без года', () => {
    const sessions = getExamSessions([{ dt: '12.01' }], [], '2026-12-15T12:00:00Z');
    expect(isExamHomeDay(calendar('2027-01-01'), sessions)).toBe(true);
    expect(isExamHomeDay(calendar('2028-01-01'), sessions)).toBe(false);
    expect(getExamSessions([{ dates: ['12.01'] }])).toEqual([]);
  });

  it('не включает режим без экзаменов или по некорректным календарным датам', () => {
    expect(getExamSessions(undefined)).toEqual([]);
    expect(getExamSessions([])).toEqual([]);
    expect(getExamSessions([{ ds: ['31.02.2027', '29.02.2027', 'лишний текст', '00.01.2027'] }])).toEqual([]);
    expect(isExamHomeDay(calendar('2028-02-29'), getExamSessions([{ ds: ['29.02.2028'] }]))).toBe(true);
  });
});
