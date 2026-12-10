import type { GroupScheduleLesson, Lesson } from '../types';
import { isLessonOnDate, mapLesson } from './schedule';

export interface TeacherLessonRef {
  group: string;
  lesson: GroupScheduleLesson;
}

export interface CollapsedTeacherLesson {
  time: string;
  subject: string;
  type: string;
  building: string;
  room: string;
  groups: string[];
}

export const buildTeacherLessons = (
  teacherName: string,
  scheduleGroups: Record<string, GroupScheduleLesson[]> | null | undefined
): TeacherLessonRef[] => {
  const target = normalizeTeacherName(teacherName);
  if (!target) return [];

  const refs: TeacherLessonRef[] = [];

  if (scheduleGroups) {
    for (const [group, lessons] of Object.entries(scheduleGroups)) {
      if (!Array.isArray(lessons)) continue;
      for (const lesson of lessons) {
        if (normalizeTeacherName(lesson.p) !== target) continue;
        refs.push({ group, lesson });
      }
    }
  }

  return refs;
};

/**
 * Возвращает true, если у преподавателя есть хотя бы одна пара в указанный день.
 */
export const hasLessonsOnDate = (
  refs: TeacherLessonRef[],
  date: Date
): boolean => {
  for (const ref of refs) {
    if (isLessonOnDate(ref.lesson, date)) return true;
  }
  return false;
};

export const getTeacherLessonsForDate = (
  refs: TeacherLessonRef[],
  date: Date
): CollapsedTeacherLesson[] => {
  const filtered = refs.filter(({ lesson }) => isLessonOnDate(lesson, date));
  return collapseLessons(filtered);
};

const normalizeTeacherName = (raw: string | null | undefined): string =>
  String(raw ?? '').trim().toUpperCase().replace(/\s+/g, ' ');

const collapseLessons = (refs: TeacherLessonRef[]): CollapsedTeacherLesson[] => {
  const map = new Map<string, CollapsedTeacherLesson>();

  for (const { group, lesson } of refs) {
    const mapped: Lesson = mapLesson(lesson);
    const key = [
      mapped.time,
      mapped.subject,
      mapped.building,
      mapped.room,
      mapped.dates.join(','),
    ].join('|');

    const existing = map.get(key);
    if (existing) {
      if (!existing.groups.includes(group)) existing.groups.push(group);
    } else {
      map.set(key, {
        time: mapped.time,
        subject: mapped.subject,
        type: mapped.type,
        building: mapped.building,
        room: mapped.room,
        groups: [group],
      });
    }
  }

  const result = [...map.values()];
  for (const item of result) item.groups.sort();
  return result.sort((a, b) => a.time.localeCompare(b.time));
};
