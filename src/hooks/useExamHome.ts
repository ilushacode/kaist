import { useMemo } from 'react';
import { useStore } from './useStore';
import { getExamSessions, isExamHomeDay } from '../utils/examSession';

export function useExamHome(today: Date): boolean {
  const exams = useStore((state) => state.selectedGroup ? state.examsGroups[state.selectedGroup] : undefined);
  const lessons = useStore((state) => state.selectedGroup ? state.scheduleGroups[state.selectedGroup] : undefined);
  const examsUpdatedAt = useStore((state) => state.examsUpdatedAt);
  const scheduleUpdatedAt = useStore((state) => state.scheduleUpdatedAt);
  const sessions = useMemo(() => getExamSessions(exams, lessons, examsUpdatedAt, scheduleUpdatedAt),
    [exams, lessons, examsUpdatedAt, scheduleUpdatedAt]);
  return isExamHomeDay(today, sessions);
}
