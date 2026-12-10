import { reportIncident } from '../utils/diagnostics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useSwipeable } from 'react-swipeable';
import { ScheduleLesson } from './schedule/ScheduleLesson';
import { ScheduleEmpty } from './schedule/ScheduleEmpty';
import { ScheduleDateRow } from './schedule/ScheduleDateRow';
import { AdBanner } from './AdBanner';
import { useStore } from '../hooks/useStore';
import { usePrefetchImage } from '../hooks/usePrefetchImage';
import { getLessonsForDate } from '../utils/schedule';
import { getDayBuilding } from '../utils/building';
import { formatDM, getLessonGaps, shiftDate } from '../utils/date';
import { EMPTY_SUBTITLES } from '../content/emptySubtitles';
import { slideVariants, slideTransition } from '../animations/variants';
import Loader from './LoaderComponent';
import { DataLoadError } from './DataLoadError';
import { useModal } from '../providers/ModalProvider';
import GroupsModal from '../modals/GroupsModal';
import type { Direction, Lesson } from '../types';
import '../styles/Schedule.css';

const EMPTY_IMAGE_SRC = `${import.meta.env.BASE_URL}images/goose_sleep.png`;

interface ScheduleComponentProps {
  showHomeAd?: boolean;
  selectedDate: Date;
  onDateChange?: (date: Date) => void;
}

export const ScheduleComponent = ({ selectedDate, onDateChange, showHomeAd = true }: ScheduleComponentProps) => {
  const selectedGroup = useStore((s) => s.selectedGroup);
  const scheduleGroups = useStore((s) => s.scheduleGroups);
  const scheduleError = useStore((s) => s.scheduleError);
  const scheduleLoading = useStore((s) => s.scheduleLoading);
  const retryBootstrap = useStore((s) => s.retryBootstrap);
  const { openModal } = useModal();
  const selectedGroupMissing = selectedGroup !== null && !scheduleLoading && !scheduleError &&
    Object.keys(scheduleGroups).length > 0 && !Object.prototype.hasOwnProperty.call(scheduleGroups, selectedGroup);
  useEffect(() => {
    if (selectedGroupMissing) reportIncident('schedule.group_missing');
  }, [selectedGroupMissing, selectedGroup]);

  const [direction, setDirection] = useState<Direction>(0);
  const [renderedDate, setRenderedDate] = useState<Date>(selectedDate);
  const [emptySubtitleIndex, setEmptySubtitleIndex] = useState(0);

  const lessons = useMemo(
    () => getLessonsForDate(scheduleGroups[selectedGroup ?? ''] ?? [], renderedDate),
    [scheduleGroups, selectedGroup, renderedDate]
  );

  // Здание дня — корпус, в котором больше всего пар в выбранный день.
  const dayBuilding = useMemo(() => getDayBuilding(lessons), [lessons]);

  // Группируем пары по времени начала
  const groupedLessons = useMemo(() => {
    const groups: Lesson[][] = [];
    for (const lesson of lessons) {
      if (groups.length > 0 && groups[groups.length - 1][0].time === lesson.time) {
        groups[groups.length - 1].push(lesson);
      } else {
        groups.push([lesson]);
      }
    }
    return groups;
  }, [lessons]);

  // Считаем промежутки, беря по одной паре из каждой группы
  const gaps = useMemo(() => {
    const representativeLessons = groupedLessons.map((g) => g[0]);
    return getLessonGaps(representativeLessons);
  }, [groupedLessons]);

  const gapByAfterIndex = useMemo(() => {
    const map = new Map<number, (typeof gaps)[number]>();
    for (const gap of gaps) map.set(gap.afterIndex, gap);
    return map;
  }, [gaps]);

  const prevDateRef = useRef(selectedDate);
  const swipeBlockRef = useRef(false);

  usePrefetchImage(EMPTY_IMAGE_SRC);

  useEffect(() => {
    const prev = new Date(prevDateRef.current);
    prev.setHours(0, 0, 0, 0);
    const next = new Date(selectedDate);
    next.setHours(0, 0, 0, 0);

    if (next.getTime() !== prev.getTime()) {
      setDirection(next > prev ? 1 : -1);
      setRenderedDate(selectedDate);
      prevDateRef.current = selectedDate;
    }
  }, [selectedDate]);

  useEffect(() => {
    setEmptySubtitleIndex((prev) => {
      if (EMPTY_SUBTITLES.length <= 1) return prev;
      let next = prev;
      while (next === prev) {
        next = Math.floor(Math.random() * EMPTY_SUBTITLES.length);
      }
      return next;
    });
  }, [renderedDate]);

  const animationKey = formatDM(renderedDate);

  const swipeHandlers = useSwipeable({
    onSwipedLeft: () => {
      if (!onDateChange) return;
      swipeBlockRef.current = true;
      setTimeout(() => {
        swipeBlockRef.current = false;
      }, 400);
      onDateChange(shiftDate(renderedDate, 1));
    },
    onSwipedRight: () => {
      if (!onDateChange) return;
      swipeBlockRef.current = true;
      setTimeout(() => {
        swipeBlockRef.current = false;
      }, 400);
      onDateChange(shiftDate(renderedDate, -1));
    },
    delta: 50,
    swipeDuration: 700,
    trackMouse: true,
    preventScrollOnSwipe: false,
    touchEventOptions: { passive: true },
  });

  const handleClickCapture = (e: React.MouseEvent) => {
    if (swipeBlockRef.current) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  const content = useMemo(() => {
    if (scheduleLoading && lessons.length === 0 && !scheduleError) {
      return (
        <div className="schedule schedule--centered">
          <Loader color={'#a8bcdd'} stroke={3} />
        </div>
      );
    }

    if (scheduleError && lessons.length === 0) {
      return (
        <DataLoadError title="Расписание не загрузилось" onRetry={retryBootstrap} />
      );
    }

    if (selectedGroupMissing) {
      return (
        <section className="data-load-error">
          <h2 className="data-load-error__title" role="status">Для группы {selectedGroup} нет расписания в загруженных данных</h2>
          <p className="data-load-error__help">Группа осталась в избранном. Можно выбрать другую.</p>
          <button type="button" className="data-load-error__action" onClick={() => openModal(GroupsModal)}>
            Выбрать группу
          </button>
        </section>
      );
    }

    if (lessons.length === 0) {
      return (
        <ScheduleEmpty
          title="Сегодня нет пар"
          subtitle={EMPTY_SUBTITLES[emptySubtitleIndex]}
        />
      );
    }

    return (
      <div className="schedule">
        {groupedLessons.map((group, i) => {
          const gap = gapByAfterIndex.get(i);
          return (
            <ScheduleLesson
              key={`${selectedGroup}-${group[0].time}`}
              lessons={group}
              date={renderedDate}
              gap={gap}
            />
          );
        })}
      </div>
    );
  }, [
    selectedGroup,
    selectedGroupMissing,
    openModal,
    scheduleLoading,
    scheduleError,
    lessons,
    renderedDate,
    emptySubtitleIndex,
    retryBootstrap,
    groupedLessons,
    gapByAfterIndex,
  ]);

  return (
    <div className="schedule-viewport-wrapper">
      {showHomeAd && <AdBanner
        placement="schedule-top"
        className="ad-banner--page"
        context={{ building: dayBuilding, group: selectedGroup }}
      />}

      <ScheduleDateRow selectedDate={selectedDate} onDateChange={onDateChange} />

      <div
        className="schedule-viewport"
        {...swipeHandlers}
        onClickCapture={handleClickCapture}
      >
        <AnimatePresence initial={false} custom={direction} mode="sync">
          <motion.div
            key={animationKey}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={slideTransition}
            className="schedule-page"
          >
            {content}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};
