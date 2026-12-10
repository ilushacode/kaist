import { memo } from 'react';
import { motion } from 'motion/react';
import { Calendar, GraduationCap, School } from 'lucide-react';
import { capitalizeName, formatBuilding } from '../../utils/string';
import { compareDay, formatDayMonth, stripLeadingZero } from '../../utils/date';
import { getExamCalendarDate } from '../../utils/examSession';
import { SPRING_DEFAULT } from '../../animations/presets';
import { TeacherLink } from '../TeacherLink';
import type { Exam } from '../../types';

const CASCADE_STEP = 0.05;

interface ExamCardProps {
  exam: Exam;
  index: number;
  today: Date;
  examsUpdatedAt: string | null;
}

const START_TIME = /^(?:[01]?\d|2[0-3]):[0-5]\d(?!\d)/;

function getExamDate(value: string, today: Date, examsUpdatedAt: string | null) {
  const date = getExamCalendarDate(value, examsUpdatedAt);
  if (!date) return { label: value, status: null };

  const label = formatDayMonth(date);
  return {
    label: value.trim().split('.').length === 3 ? `${label} ${date.getFullYear()}` : label,
    status: compareDay(date, today),
  };
}

export const ExamCard = memo(function ExamCard({ exam, index, today, examsUpdatedAt }: ExamCardProps) {
  const startTime = exam.time.trim().match(START_TIME)?.[0];
  const dates = exam.dates.map((date) => getExamDate(date, today, examsUpdatedAt));
  // Карточка с несколькими датами остаётся обычной до последней из них.
  const isPast = dates.length > 0 && dates.every(({ status }) => status === -1);

  return (
    <motion.article
      className={isPast ? 'exams__item exams__item--past' : 'exams__item'}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...SPRING_DEFAULT, delay: index * CASCADE_STEP }}
    >
      {(exam.dates.length > 0 || startTime) && (
        <header className="exams__header">
          <Calendar size={14} strokeWidth={2} aria-hidden="true" />
          <div className="exams__datetime">
            {dates.map(({ label, status }, di) => (
              <span
                key={`d-${di}`}
                className={[
                  'exams__date',
                  status === -1 && 'exams__date--past',
                  status === 0 && 'exams__date--today',
                ].filter(Boolean).join(' ')}
              >
                {label}
                {di < exam.dates.length - 1 ? ',' : ''}
              </span>
            ))}
            {startTime && (
              <span className="exams__time">
                {exam.dates.length > 0 && <span aria-hidden="true">{' · '}</span>}
                {stripLeadingZero(startTime)}
              </span>
            )}
          </div>
        </header>
      )}

      <h3 className="exams__title">{exam.subject}</h3>

      <div className="exams__meta">
        {exam.teacher && (
          <span className="exams__meta__row">
            <GraduationCap size={14} strokeWidth={1.6} />
            <TeacherLink
              teacher={exam.teacher}
              display={capitalizeName(exam.teacher)}
              className="exams__meta__text"
            />
          </span>
        )}

        {(exam.building || exam.room) && (
          <span className="exams__meta__row">
            <School size={14} strokeWidth={1.6} />
            <span className="exams__meta__text">
              {exam.building ? formatBuilding(exam.building) : ''}
              {exam.building && exam.room ? ' — ' : ''}
              {exam.room}
            </span>
          </span>
        )}
      </div>
    </motion.article>
  );
});
