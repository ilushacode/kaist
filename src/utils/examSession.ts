import type { GroupExamRaw, GroupScheduleLesson } from '../types';

const DAY_MS = 86_400_000;
const dayKey = (year: number, month: number, day: number) => Date.UTC(year, month, day) / DAY_MS;
const fromKey = (key: number) => new Date(key * DAY_MS);

function dataDay(value: unknown, anchor?: number): number | undefined {
  if (typeof value !== 'string') return;
  const match = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?$/.exec(value.trim());
  if (!match) return;
  const day = Number(match[1]);
  const month = Number(match[2]) - 1;
  const validated = (year: number) => {
    const key = dayKey(year, month, day);
    const date = fromKey(key);
    return date.getUTCFullYear() === year && date.getUTCMonth() === month &&
      date.getUTCDate() === day ? key : undefined;
  };
  if (match[3]) return validated(Number(match[3]));
  if (anchor === undefined) return;
  const year = fromKey(anchor).getUTCFullYear();
  return [year, year - 1, year + 1].map(validated).filter((key): key is number => key !== undefined)
    .sort((a, b) => Math.abs(a - anchor) - Math.abs(b - anchor))[0];
}

function snapshotDay(updatedAt?: string | null): number | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/.exec(updatedAt ?? '');
  return match ? dataDay(`${match[3]}.${match[2]}.${match[1]}`) : undefined;
}

// Та же календарная дата, что используется для границ сессии.
export function getExamCalendarDate(value: string, updatedAt?: string | null): Date | null {
  const day = dataDay(value, snapshotDay(updatedAt));
  if (day === undefined) return null;
  const date = fromKey(day);
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function monthKey(day: number): number {
  const date = fromKey(day);
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
}

export interface ExamSession {
  starts: number;
  ends: number;
}

export function getExamSessions(
  exams?: readonly GroupExamRaw[],
  lessons?: readonly GroupScheduleLesson[],
  examsUpdatedAt?: string | null,
  scheduleUpdatedAt?: string | null,
): ExamSession[] {
  const examsAnchor = snapshotDay(examsUpdatedAt);
  const scheduleAnchor = snapshotDay(scheduleUpdatedAt);
  const dates = new Set<number>();
  for (const exam of exams ?? []) {
    const raw = exam?.ds ?? exam?.dt ?? exam?.dates;
    for (const value of Array.isArray(raw) ? raw : [raw]) {
      const date = dataDay(value, examsAnchor);
      if (date !== undefined) dates.add(date);
    }
  }
  if (!dates.size) return [];
  const lessonDates = new Set<number>();
  for (const lesson of lessons ?? []) {
    // Без даты еженедельная пара не задаёт дату окончания семестра.
    for (const value of Array.isArray(lesson?.ds) ? lesson.ds : []) {
      const date = dataDay(value, scheduleAnchor);
      if (date !== undefined) lessonDates.add(date);
    }
  }

  const sessions: ExamSession[] = [];
  for (const day of [...dates].sort((a, b) => a - b)) {
    const previous = sessions.at(-1);
    // Месяц без экзаменов разделяет сессии, в том числе в старом офлайн-кэше.
    if (previous && monthKey(day) <= monthKey(previous.ends) + 1) previous.ends = day;
    else {
      const date = fromKey(day);
      sessions.push({ starts: dayKey(date.getUTCFullYear(), date.getUTCMonth(), 1), ends: day });
    }
  }

  return sessions.flatMap(({ starts, ends }) => {
    for (const day of lessonDates) if (day >= starts && day <= ends) starts = day + 1;
    return starts <= ends ? [{ starts, ends }] : [];
  });
}

export function isExamHomeDay(today: Date, sessions: readonly ExamSession[]): boolean {
  const key = dayKey(today.getFullYear(), today.getMonth(), today.getDate());
  return sessions.some(({ starts, ends }) => starts <= key && key <= ends);
}
