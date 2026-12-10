import { School } from 'lucide-react';
import { formatBuilding } from '../../utils/string';
import { getLessonTypeLabel } from '../../utils/lesson';
import {
  addMinutes,
  isLessonNow,
  isLessonPast,
  stripLeadingZero,
} from '../../utils/date';
import type { CollapsedTeacherLesson } from '../../utils/teacherSchedule';
import '../../styles/TeacherLesson.css';

const LESSON_DURATION_MIN = 90;

interface TeacherLessonCardProps {
  item: CollapsedTeacherLesson;
  date: Date;
}

export const TeacherLessonCard = ({
  item,
  date,
}: TeacherLessonCardProps) => {
  const end = addMinutes(item.time, LESSON_DURATION_MIN);

  const isActive = isLessonNow(date, item.time, end);
  const isPast = isLessonPast(date, end);

  const className = [
    'teacher_lesson',
    isActive && 'teacher_lesson--active',
    isPast && 'teacher_lesson--past',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <article className={className}>
      <header className="teacher_lesson__header">
        <span className="teacher_lesson__time">
          {stripLeadingZero(item.time)}
        </span>
        {item.type && (
          <span className="teacher_lesson__type">
            {getLessonTypeLabel(item.type)}
          </span>
        )}
      </header>

      <h4 className="teacher_lesson__subject">{item.subject}</h4>

      <div className="teacher_lesson__meta">
        {(item.building || item.room) && (
          <span className="teacher_lesson__meta__row">
            <School size={13} strokeWidth={1.6} />
            <span className="teacher_lesson__meta__text">
              {item.building ? formatBuilding(item.building) : ''}
              {item.building && item.room ? ' — ' : ''}
              {item.room}
            </span>
          </span>
        )}
        {item.groups.length > 0 && (
          <span className="teacher_lesson__meta__row teacher_lesson__meta__row--groups">
            <span className="teacher_lesson__groups-label">Группы:</span>
            <span className="teacher_lesson__meta__text teacher_lesson__meta__text--groups">
              {item.groups.join(', ')}
            </span>
          </span>
        )}
      </div>
    </article>
  );
};