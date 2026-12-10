import { reportIncident } from './utils/diagnostics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence } from 'motion/react';
import './App.css'; 
import { LoaderScreen } from './screens/LoaderScreen';
import { UnsupportedBrowserScreen } from './screens/UnsupportedBrowserScreen';
import { SetGroupComponent } from './components/SetGroupComponent';
import { DataLoadError } from './components/DataLoadError';
import { HelloComponent } from './components/HelloComponent';
import useBootstrap from './hooks/useBootstrap';
import { useStore } from './hooks/useStore';
import { SchedulePage } from './pages/SchedulePage';
import { StudentsPage } from './pages/StudentsPage';
import { TeachersPage } from './pages/TeachersPage';
import { ExamsPage } from './pages/ExamsPage';
import { TasksPage } from './pages/TasksPage';
import { InstallBanner } from './components/InstallBannerComponent';
import { compareDay, getMondayOfWeek, getSemesterRange, shiftDate, startOfDay } from './utils/date';
import { useTheme } from './hooks/useTheme';
import { useStats } from './hooks/useStats';
import {
  checkBrowserSupport,
  type SupportIssue,
} from './utils/browserSupport';

function App() {
  useTheme();
  useStats();

  const [today, setToday] = useState(() => startOfDay(new Date()));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      const now = new Date();
      const next = startOfDay(now);
      setToday((old) => compareDay(old, next) === 0 ? old : next);
      timer = setTimeout(refresh, Math.max(1, shiftDate(next, 1).getTime() - now.getTime()));
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const location = useLocation();
  const [selectedDate, setSelectedDate] = useState<Date>(today);
  const [helloPassed, setHelloPassed] = useState(false);

  // ── Проверка совместимости браузера ──
  const [supportIssues, setSupportIssues] = useState<SupportIssue[] | null>(null);
  const [supportChecked, setSupportChecked] = useState(false);

  useEffect(() => {
    let cancelled = false;

    checkBrowserSupport()
      .then((report) => {
        if (cancelled) return;
        if (!report.ok) reportIncident('browser.unsupported', { issues: report.issues });
        setSupportIssues(report.ok ? [] : report.issues);
        setSupportChecked(true);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        reportIncident('browser.probe_failed', { error });
        setSupportIssues([]);
        setSupportChecked(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const hasHydrated = useStore((s) => s._hasHydrated);
  const groups = useStore((s) => s.groups);
  const selectedGroup = useStore((s) => s.selectedGroup);
  const retryBootstrap = useStore((s) => s.retryBootstrap);
  const dataUnavailable = useStore((s) =>
    s.scheduleError || s.examsError || s.studentsError ||
    s.scheduleLoading || s.examsLoading || s.studentsLoading
  );
  const bootstrapStatus = useBootstrap();

  const prevGroupRef = useRef(selectedGroup);
  useEffect(() => {
    if (prevGroupRef.current !== selectedGroup) {
      prevGroupRef.current = selectedGroup;
      setSelectedDate(startOfDay(new Date()));
    }
  }, [selectedGroup]);

  const previousToday = useRef(today);
  useEffect(() => {
    const previous = previousToday.current;
    previousToday.current = today;
    if (compareDay(previous, today) !== 0) {
      setSelectedDate((date) => {
        const { start, end } = getSemesterRange(today);
        return compareDay(date, previous) === 0 ||
          compareDay(date, start) < 0 || compareDay(date, end) > 0 ? today : date;
      });
    }
  }, [today]);

  const { start: semesterStart, end: semesterEnd } = useMemo(
    () => getSemesterRange(today),
    [today]
  );

  const currentMonday = useMemo(() => getMondayOfWeek(selectedDate), [selectedDate]);

  const previousMonday = shiftDate(currentMonday, -7);
  const nextMonday = shiftDate(currentMonday, 7);
  const canPrev = compareDay(shiftDate(previousMonday, 6), semesterStart) >= 0;
  const canNext = compareDay(nextMonday, semesterEnd) <= 0;

  const selectDateInSemester = (date: Date) => {
    const { start, end } = getSemesterRange(startOfDay(new Date()));
    if (compareDay(date, start) >= 0 && compareDay(date, end) <= 0) setSelectedDate(date);
  };
  const handlePrevWeek = () => {
    if (canPrev) selectDateInSemester(
      compareDay(previousMonday, semesterStart) < 0 ? semesterStart : previousMonday,
    );
  };
  const handleNextWeek = () => {
    if (canNext) selectDateInSemester(nextMonday);
  };

  if (!supportChecked || !hasHydrated) {
    return <LoaderScreen />;
  }

  if (supportIssues && supportIssues.length > 0) {
    return (
      <div className="container theme_light">
        <UnsupportedBrowserScreen />
      </div>
    );
  }

  if (bootstrapStatus === 'loading') return <LoaderScreen />;

  if (bootstrapStatus === 'error' || bootstrapStatus === 'timeout') {
    return (
      <main className="container">
        <DataLoadError
          title={bootstrapStatus === 'timeout' ? 'Загрузка заняла слишком много времени' : 'Данные не загрузились'}
          onRetry={retryBootstrap}
        />
      </main>
    );
  }

  if (groups.length === 0 && !helloPassed) {
    return (
      <div className="container theme_light">
        <HelloComponent onContinue={() => setHelloPassed(true)} />
      </div>
    );
  }

  if (groups.length === 0) {
    return <SetGroupComponent />;
  }

  return (
    <div className="container">
      <AnimatePresence mode="wait" initial={false}>
        <Routes location={location} key={location.pathname}>
          <Route
            path="/"
            element={
              <SchedulePage
                today={today}
                selectedDate={selectedDate}
                setSelectedDate={selectDateInSemester}
                onPrevWeek={handlePrevWeek}
                onNextWeek={handleNextWeek}
                canPrev={canPrev}
                canNext={canNext}
              />
            }
          />
          <Route path="/students" element={<StudentsPage />} />
          <Route path="/teachers" element={<TeachersPage />} />
          <Route path="/exams" element={<ExamsPage />} />
          <Route path="/tasks" element={<TasksPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AnimatePresence>

      {!dataUnavailable && <InstallBanner />}
    </div>
  );
}

export default App;