import { describe, it, expect } from 'vitest';
import {
  getLessonGroups,
  isEvenWeek,
  isLessonOnDate,
  mapLesson,
  getLessonsForDate,
} from '../schedule';
import { getSemesterRange, isEvenAcademicWeek } from '../date';
import type { GroupScheduleLesson } from '../../types';

describe('единый календарь', () => {
  it.each([
    [new Date(2027, 0, 13), new Date(2027, 0, 1), new Date(2027, 4, 31)],
    [new Date(2026, 8, 7), new Date(2026, 8, 1), new Date(2026, 11, 31)],
    [new Date(2026, 6, 1), new Date(2026, 5, 1), new Date(2026, 7, 31)],
  ])('диапазон содержит выбранный день', (today, start, end) => {
    expect(getSemesterRange(today)).toEqual({ start, end });
  });

  it('показывает пары той же чётности, что подписана в шапке', () => {
    const monday = new Date(2027, 8, 6);
    expect(isEvenWeek(monday)).toBe(isEvenAcademicWeek(monday));
    expect(isEvenAcademicWeek(monday)).toBe(true);
    expect(getLessonsForDate([
      { d: '1', t: '09:00', ds: ['чет'], s: 'Чётная' },
      { d: '1', t: '09:00', ds: ['нечет'], s: 'Нечётная' },
    ], monday).map(({ subject }) => subject)).toEqual(['Чётная']);
  });
});

describe('getLessonGroups', () => {
  it('сверяет фактический день и тип пары, а не весь список дат', () => {
    const date = new Date(2027, 8, 6);
    const base = { t: '09:00', s: 'Физика', k: 'лек', b: '3', a: '423', p: 'Иванов' };
    const source = { ...base, d: '1', ds: ['06.09', '13.09'] };
    expect(getLessonGroups({
      '3439': [source],
      '3440': [{ ...base, t: '9:00', ds: ['06.09.2027'] }],
      '3441': [{ ...base, d: '2' }],
      '3442': [{ ...base, d: '1', ds: ['нечет'] }],
      '3443': [{ ...base, d: '1', k: 'лаб' }],
    }, mapLesson(source), date)).toEqual(['3439', '3440']);
  });
});

describe('isLessonOnDate', () => {
  const monday = new Date(2025, 8, 8);
  monday.setHours(0, 0, 0, 0);

  it('совпадает по дню недели без ds', () => {
    const lesson: GroupScheduleLesson = { d: '1' };
    expect(isLessonOnDate(lesson, monday)).toBe(true);
  });

  it('не совпадает по дню недели', () => {
    const lesson: GroupScheduleLesson = { d: '2' };
    expect(isLessonOnDate(lesson, monday)).toBe(false);
  });

  it('совпадает по конкретной дате', () => {
    const lesson: GroupScheduleLesson = { d: '1', ds: ['08.09'] };
    expect(isLessonOnDate(lesson, monday)).toBe(true);
  });

  it('совпадает по полной дате', () => {
    const lesson: GroupScheduleLesson = { d: '1', ds: ['08.09.2025'] };
    expect(isLessonOnDate(lesson, monday)).toBe(true);
  });
});

describe('mapLesson', () => {
  it('преобразует сырое занятие', () => {
    const raw: GroupScheduleLesson = {
      t: '09:00',
      s: 'Матан',
      k: 'лек',
      b: '3',
      a: '423',
      p: 'Иванов',
      u: 'Кафедра',
      ds: ['чет', '12.10'],
    };
    const mapped = mapLesson(raw);
    expect(mapped.time).toBe('09:00');
    expect(mapped.subject).toBe('Матан');
    expect(mapped.type).toBe('lec');
    expect(mapped.dates).toEqual(['12.10']);
  });

  it('подставляет дефолты', () => {
    const mapped = mapLesson({});
    expect(mapped.time).toBe('');
    expect(mapped.subject).toBe('');
    expect(mapped.dates).toEqual([]);
  });
});

describe('getLessonsForDate', () => {
  const monday = new Date(2025, 8, 8);
  monday.setHours(0, 0, 0, 0);

  it('возвращает [] для undefined', () => {
    expect(getLessonsForDate(undefined, monday)).toEqual([]);
  });

  it('фильтрует и сортирует по времени', () => {
    const lessons: GroupScheduleLesson[] = [
      { d: '1', t: '11:00', s: 'B' },
      { d: '1', t: '9:00', s: 'A' },
      { d: '2', t: '10:00', s: 'C' },
    ];
    const result = getLessonsForDate(lessons, monday);
    expect(result).toHaveLength(2);
    expect(result[0].subject).toBe('A');
    expect(result[1].subject).toBe('B');
  });
});