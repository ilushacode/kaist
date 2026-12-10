import { useMemo } from 'react';
import { useCalendarDay } from '../hooks/useCalendarDay';
import { useStore } from '../hooks/useStore';
import { getExamsForGroup } from '../utils/exams';
import { usePrefetchImage } from '../hooks/usePrefetchImage';
import Loader from './LoaderComponent';
import { DataLoadError } from './DataLoadError';
import { ExamCard } from './exams/ExamCard';
import { ExamEmpty } from './exams/ExamEmpty';
import '../styles/Exams.css';

const EMPTY_IMAGE_SRC = `${import.meta.env.BASE_URL}images/goose_sleep.webp`;

export const ExamsComponent = () => {
  const selectedGroup = useStore((s) => s.selectedGroup);
  const today = useCalendarDay();
  const examsUpdatedAt = useStore((s) => s.examsUpdatedAt);
  const examsGroups = useStore((s) => s.examsGroups);
  const examsError = useStore((s) => s.examsError);
  const examsLoading = useStore((s) => s.examsLoading);
  const retryBootstrap = useStore((s) => s.retryBootstrap);

  usePrefetchImage(EMPTY_IMAGE_SRC);

  const exams = useMemo(
    () => getExamsForGroup(examsGroups, selectedGroup),
    [examsGroups, selectedGroup]
  );

  if (examsLoading && exams.length === 0 && !examsError) {
    return (
      <div className="exams__centred">
        <Loader color={'#a8bcdd'} stroke={3} />
      </div>
    );
  }

  if (examsError && exams.length === 0) {
    return (
      <DataLoadError title="Экзамены не загрузились" onRetry={retryBootstrap} />
    );
  }

  if (exams.length === 0) {
    return (
      <ExamEmpty
        title="Экзаменов пока нет"
        subtitle="Отдыхай, пока можешь"
        imageSrc={EMPTY_IMAGE_SRC}
      />
    );
  }

  return (
    <div className="exams">
      {exams.map((exam, i) => (
        <ExamCard key={`${exam.subject}-${exam.time}-${i}`} exam={exam} index={i} today={today} examsUpdatedAt={examsUpdatedAt} />
      ))}
    </div>
  );
};