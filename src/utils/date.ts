const MONTHS_GENITIVE = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

export const startOfDay = (date: Date | string | number): Date => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};

export const compareDay = (a: Date, b: Date): -1 | 0 | 1 => {
  const ay = a.getFullYear();
  const am = a.getMonth();
  const ad = a.getDate();
  const by = b.getFullYear();
  const bm = b.getMonth();
  const bd = b.getDate();

  if (ay !== by) return ay < by ? -1 : 1;
  if (am !== bm) return am < bm ? -1 : 1;
  if (ad !== bd) return ad < bd ? -1 : 1;
  return 0;
};

export const formatDM = (date: Date | string | number): string => {
  const d = new Date(date);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}.${month}`;
};

export const formatISO = (date: Date | string | number): string => {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const formatDayMonth = (date: Date | string | number): string => {
  const d = new Date(date);
  return `${d.getDate()} ${MONTHS_GENITIVE[d.getMonth()]}`;
};

export const shiftDate = (date: Date, days: number): Date => {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  d.setHours(0, 0, 0, 0);
  return d;
};

export const getMondayOfWeek = (date: Date): Date => {
  const d = startOfDay(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
};

export const getSemesterRange = (today: Date): { start: Date; end: Date } => {
  const year = today.getFullYear();
  const month = today.getMonth();
  if (month >= 8) return { start: new Date(year, 8, 1), end: new Date(year, 11, 31) };
  if (month < 5) return { start: new Date(year, 0, 1), end: new Date(year, 5, 0) };
  return { start: new Date(year, 5, 1), end: new Date(year, 8, 0) };
};

/**
 * Чётность учебной недели: год начинается 1 сентября, недели идут с понедельника.
 * Чередование продолжается без сброса в январе и феврале.
 */
export const isEvenAcademicWeek = (date: Date): boolean => {
  const year = date.getFullYear() - (date.getMonth() < 8 ? 1 : 0);
  const startMonday = getMondayOfWeek(new Date(year, 8, 1));
  const monday = getMondayOfWeek(date);
  // Сравниваем календарные даты в UTC, чтобы переходы часового пояса не влияли на счёт.
  const start = Date.UTC(startMonday.getFullYear(), startMonday.getMonth(), startMonday.getDate());
  const current = Date.UTC(monday.getFullYear(), monday.getMonth(), monday.getDate());
  const weekIndex = (current - start) / (7 * 24 * 60 * 60 * 1000);
  // В 2026/27 учебном году неделя 23–29 ноября чётная.
  // Она отстоит на 12 недель от недели 1 сентября, поэтому та тоже чётная.
  const evenWeekIndex = year === 2026 ? 0 : 1;
  return weekIndex % 2 === evenWeekIndex;
};

export const parseTimeToMinutes = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};

export const addMinutes = (time: string, minutesToAdd = 90): string => {
  const total = parseTimeToMinutes(time) + minutesToAdd;
  const hours = Math.floor(total / 60) % 24;
  const minutes = total % 60;
  return `${hours}:${String(minutes).padStart(2, '0')}`;
};

export const stripLeadingZero = (time: string): string => {
  const [hours, minutes] = time.split(':');
  return `${Number(hours)}:${minutes}`;
};

export const isLessonNow = (lessonDate: Date, start: string, end: string): boolean => {
  if (!(lessonDate instanceof Date)) return false;
  const now = new Date();
  if (compareDay(lessonDate, now) !== 0) return false;
  const current = now.getHours() * 60 + now.getMinutes();
  return current >= parseTimeToMinutes(start) && current <= parseTimeToMinutes(end);
};

export const isLessonPast = (lessonDate: Date, end: string): boolean => {
  if (!(lessonDate instanceof Date)) return false;
  const now = new Date();
  const cmp = compareDay(lessonDate, now);
  if (cmp < 0) return true;
  if (cmp > 0) return false;
  const current = now.getHours() * 60 + now.getMinutes();
  return current > parseTimeToMinutes(end);
};

// Если в файле нет года, для карточки пары берём ближайшую к её дате запись.
const parseLessonDay = (value: string, anchor?: Date): Date | null => {
  const match = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?$/.exec(value.trim());
  if (!match) return null;
  const [, dayText, monthText, yearText] = match;
  const day = Number(dayText);
  const month = Number(monthText) - 1;
  const fromYear = (year: number) => {
    const date = new Date(year, month, day);
    return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day
      ? date
      : null;
  };
  if (yearText) return fromYear(Number(yearText));
  if (!anchor) return fromYear(new Date().getFullYear());
  const year = anchor.getFullYear();
  const dates = [year, year - 1, year + 1].map(fromYear).filter((d): d is Date => d !== null);
  const center = startOfDay(anchor).getTime();
  return dates.sort((a, b) => Math.abs(a.getTime() - center) - Math.abs(b.getTime() - center))[0] ?? null;
};

export const isPastDay = (value: string, anchor?: Date): boolean => {
  const date = parseLessonDay(value, anchor);
  return date !== null && compareDay(date, new Date()) < 0;
};

export const isTodayDay = (value: string, anchor?: Date): boolean => {
  const date = parseLessonDay(value, anchor);
  return date !== null && compareDay(date, new Date()) === 0;
};

export const todayStamp = (): string => formatISO(new Date());

/* ─── Промежутки между парами ───────────────────────────────── */

/** Длительность одной пары (минуты). */
export const LESSON_DURATION_MIN = 90;

/**
 * Порог, выше которого промежуток считается «окном», а не «переменой».
 * Всё, что <= 40 минут — перемена, всё, что больше — окно.
 */
export const BREAK_MAX_MIN = 40;

export type GapKind = 'break' | 'window';

export interface LessonGap {
  /** Индекс пары СЛЕВА (после которой идёт промежуток). */
  afterIndex: number;
  /** Длительность промежутка в минутах. */
  minutes: number;
  /** 'break' (<= 40) или 'window' (> 40). */
  kind: GapKind;
}

interface TimeRangeLike {
  time: string;
}

/**
 * Считает промежутки между последовательными парами дня.
 *
 * Пары должны быть уже отсортированы по времени (как отдаёт
 * `getLessonsForDate`). Функция не сортирует — это ответственность
 * вызывающего, чтобы не скрывать баги в порядке.
 *
 * Правила:
 *  - меньше двух пар → пустой массив;
 *  - промежуток <= 0 (пересечение/вплотную) → промежуток не выводим;
 *  - 0 < gap <= BREAK_MAX_MIN → 'break';
 *  - gap > BREAK_MAX_MIN → 'window'.
 */
export const getLessonGaps = (lessons: TimeRangeLike[]): LessonGap[] => {
  if (!Array.isArray(lessons) || lessons.length < 2) return [];

  const gaps: LessonGap[] = [];

  for (let i = 0; i < lessons.length - 1; i++) {
    const current = lessons[i];
    const next = lessons[i + 1];
    if (!current?.time || !next?.time) continue;

    const end = parseTimeToMinutes(current.time) + LESSON_DURATION_MIN;
    const start = parseTimeToMinutes(next.time);
    const minutes = start - end;

    if (minutes <= 0) continue;

    gaps.push({
      afterIndex: i,
      minutes,
      kind: minutes > BREAK_MAX_MIN ? 'window' : 'break',
    });
  }

  return gaps;
};
