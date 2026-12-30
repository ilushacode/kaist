import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useStore } from '../hooks/useStore';
import { capitalizeName } from '../utils/string';
import { compareDay, formatISO, getSemesterRange } from '../utils/date';
import { useCalendarDay } from '../hooks/useCalendarDay';
import {
  buildTeacherLessons,
  getTeacherLessonsForDate,
  hasLessonsOnDate,
} from '../utils/teacherSchedule';
import { TeacherDayList } from '../components/teacher/TeacherDayList';
import { TeacherLessonCard } from '../components/teacher/TeacherLessonCard';
import Loader from '../components/LoaderComponent';
import { useSlideDirection } from '../hooks/useSlideDirection';
import { slideVariants, slideTransition } from '../animations/variants';
import '../styles/TeacherModal.css';

interface TeacherModalProps {
  teacher: string;
}

export default function TeacherModal({ teacher }: TeacherModalProps) {
  const scheduleGroups = useStore((s) => s.scheduleGroups);
  const scheduleLoading = useStore((s) => s.scheduleLoading);
  const scheduleError = useStore((s) => s.scheduleError);

  const refs = useMemo(
    () => buildTeacherLessons(teacher, scheduleGroups),
    [teacher, scheduleGroups]
  );

  const today = useCalendarDay();
  const [selectedDate, setSelectedDate] = useState<Date>(today);
  const previousToday = useRef(today);
  useEffect(() => {
    const previous = previousToday.current;
    previousToday.current = today;
    if (compareDay(previous, today) !== 0) {
      const { start, end } = getSemesterRange(today);
      setSelectedDate((date) => compareDay(date, previous) === 0 ||
        compareDay(date, start) < 0 || compareDay(date, end) > 0 ? today : date);
    }
  }, [today]);
  const { renderedDate, direction } = useSlideDirection(selectedDate);

  const lessons = useMemo(
    () => getTeacherLessonsForDate(refs, renderedDate),
    [refs, renderedDate]
  );

  const isBusyDay = (date: Date) => hasLessonsOnDate(refs, date);

  const animationKey = formatISO(renderedDate);

  if (scheduleLoading && refs.length === 0 && !scheduleError) {
    return (
      <div className="teacher_modal">
        <div className="teacher_modal__centred">
          <Loader color={'#a8bcdd'} stroke={3} />
        </div>
      </div>
    );
  }

  return (
    <div className="teacher_modal">
      <header className="teacher_modal__header">
        <span className="teacher_modal__label">Преподаватель</span>
        <h2 className="teacher_modal__title">{capitalizeName(teacher)}</h2>
      </header>

      <TeacherDayList
        today={today}
        selectedDate={selectedDate}
        setSelectedDate={setSelectedDate}
        isBusyDay={isBusyDay}
      />

      <div className="teacher_modal__viewport">
        <AnimatePresence initial={false} custom={direction} mode="sync">
          <motion.div
            key={animationKey}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={slideTransition}
            className="teacher_modal__slide"
          >
            {lessons.length === 0 ? (
              <div className="teacher_modal__empty">
                <p className="teacher_modal__empty__title">Свободный день</p>
                <p className="teacher_modal__empty__subtitle">
                  В этот день пар нет
                </p>
              </div>
            ) : (
              <div className="teacher_modal__list">
                {lessons.map((item, i) => (
                  <TeacherLessonCard key={i} item={item} date={renderedDate} />
                ))}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}