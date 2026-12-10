import { formatDM, isEvenAcademicWeek, parseTimeToMinutes } from './date';
import { getLessonType } from './lesson';
import type { GroupScheduleLesson, Lesson } from '../types';

const EVEN_WEEK = 'чет';
const ODD_WEEK = 'нечет';

// Единый учебный календарь для фильтра и подписи недели.
export const isEvenWeek = isEvenAcademicWeek;

const toFullDate = (date: Date): string => {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${date.getFullYear()}`;
};

const isSameWeekday = (lesson: GroupScheduleLesson, date: Date): boolean =>
  !lesson?.d || lesson.d === String(date.getDay());

export const isLessonOnDate = (lesson: GroupScheduleLesson, date: Date): boolean => {
  const ds = lesson?.ds ?? [];
  if (ds.length === 0) return isSameWeekday(lesson, date);
  if (ds.includes(formatDM(date)) || ds.includes(toFullDate(date))) return true;
  const parity = isEvenWeek(date) ? EVEN_WEEK : ODD_WEEK;
  return ds.includes(parity) && isSameWeekday(lesson, date);
};

// Даты повторений не входят в ключ: обновление списка дат сохраняет выбор пользователя.
export const getLessonSeriesKey = (lesson: GroupScheduleLesson): string =>
  JSON.stringify([
    lesson.s, getLessonType(lesson.k), lesson.t, lesson.p,
    lesson.b, lesson.a, lesson.u, lesson.d,
    ...(lesson.ds ?? []).filter((value) => value === EVEN_WEEK || value === ODD_WEEK).sort(),
  ].map((value) => (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()));

export const mapLesson = (lesson: GroupScheduleLesson): Lesson => ({
  seriesKey: getLessonSeriesKey(lesson),
  time: lesson?.t ?? '',
  subject: lesson?.s ?? '',
  type: getLessonType(lesson?.k),
  building: lesson?.b ?? '',
  room: lesson?.a ?? '',
  teacher: lesson?.p ?? '',
  department: lesson?.u ?? '',
  dates: (lesson?.ds ?? []).filter((value) => /\d/.test(value)),
});

export const getLessonsForDate = (
  lessons: GroupScheduleLesson[] | undefined,
  date: Date
): Lesson[] => {
  if (!Array.isArray(lessons) || !(date instanceof Date)) return [];
  return lessons
    .filter((lesson) => isLessonOnDate(lesson, date))
    .map(mapLesson)
    .sort((a, b) => {
      const first = parseTimeToMinutes(a.time);
      const second = parseTimeToMinutes(b.time);
      if (!Number.isFinite(first)) return Number.isFinite(second) ? 1 : 0;
      if (!Number.isFinite(second)) return -1;
      return first - second;
    });
};

/** Ищет группы, у которых эта пара действительно идёт в выбранный день. */
export const getLessonGroups = (
  scheduleGroups: Record<string, GroupScheduleLesson[]> | null | undefined,
  targetLesson: Lesson,
  date: Date,
): string[] => {
  if (!scheduleGroups) return [];
  const targetTime = parseTimeToMinutes(targetLesson.time);
  return Object.entries(scheduleGroups)
    .filter(([, lessons]) => lessons.some((source) => {
      if (!isLessonOnDate(source, date)) return false;
      const lesson = mapLesson(source);
      return (lesson.time === targetLesson.time || parseTimeToMinutes(lesson.time) === targetTime)
        && lesson.subject === targetLesson.subject
        && lesson.type === targetLesson.type
        && lesson.room === targetLesson.room
        && lesson.building === targetLesson.building
        && lesson.teacher === targetLesson.teacher;
    }))
    .map(([group]) => group)
    .sort((a, b) => a.localeCompare(b, 'ru'));
};
