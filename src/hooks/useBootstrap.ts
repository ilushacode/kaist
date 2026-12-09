import { useEffect, useState } from 'react';
import { useStore } from './useStore';
import { fetchHashes, type AppHashes } from '../api/hash';
import { fetchSchedule, fetchExams, fetchStudents, type DataResult } from '../api/data';
import { isCancelError } from '../api/client';
import { BOOTSTRAP_TIMEOUT_MS } from '../config';
import { hasGroupData } from '../utils/groupData';

const CACHE_LOAD_TIMEOUT_MS = 10_000;
const HASH_TIMEOUT_MS = 5_000;

type BootstrapStatus = 'loading' | 'ready' | 'error';

export default function useBootstrap(): BootstrapStatus {
  const bootstrapRetry = useStore((s) => s.bootstrapRetry);
  const allDataReady = useStore((s) =>
    hasGroupData(s.scheduleGroups) && hasGroupData(s.examsGroups) && hasGroupData(s.studentsGroups)
  );
  const [finishedAttempt, setFinishedAttempt] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const cacheController = new AbortController();
    const { signal } = controller;

    async function run() {
      const cacheTimer = setTimeout(() => cacheController.abort(), CACHE_LOAD_TIMEOUT_MS);
      try {
        await Promise.race([
          useStore.getState().loadHeavyCache(cacheController.signal),
          new Promise<void>((resolve) => {
            cacheController.signal.addEventListener('abort', () => resolve(), { once: true });
          }),
        ]);
      } finally {
        clearTimeout(cacheTimer);
      }
      if (signal.aborted) return;

      const networkTimer = setTimeout(() => {
        controller.abort(new DOMException('timeout', 'TimeoutError'));
      }, BOOTSTRAP_TIMEOUT_MS);

      try {
        let hashes: AppHashes | null = null;
        try {
          hashes = await fetchHashes({ signal, timeout: HASH_TIMEOUT_MS });
        } catch (error) {
          if (!isCancelError(error)) console.warn('Bootstrap: /api/hash недоступен.', error);
        }

        const s = useStore.getState();
        const update = async <T>(
          section: keyof AppHashes,
          cachedGroups: T,
          localHash: string | null,
          fetchData: (options: { signal: AbortSignal }) => Promise<DataResult<T>>,
          save: (data: DataResult<T>) => void,
          setLoading: (value: boolean) => void,
          setError: (value: boolean) => void,
        ) => {
          if (cancelled) return;
          const hasCache = hasGroupData(cachedGroups);
          const serverHash = hashes?.[section] ?? null;

          setError(false);
          if (hasCache && (!serverHash || serverHash === localHash)) return;

          setLoading(!hasCache);
          try {
            const data = await fetchData({ signal });
            if (signal.aborted) throw signal.reason;
            if (!hasGroupData(data.groups)) throw new Error('Empty or invalid data');
            save({ ...data, contentHash: data.contentHash ?? serverHash });
          } catch (error) {
            if (cancelled) return;
            console.warn(`Bootstrap: /data/${section} недоступен.`, error);
            if (!hasCache) setError(true);
          } finally {
            if (!cancelled) setLoading(false);
          }
        };

        // Обновление одного раздела не задерживает запросы остальных.
        await Promise.all([
          update('schedule', s.scheduleGroups, s.scheduleHash, fetchSchedule,
            s.setScheduleCache, s.setScheduleLoading, s.setScheduleError),
          update('exams', s.examsGroups, s.examsHash, fetchExams,
            s.setExamsCache, s.setExamsLoading, s.setExamsError),
          update('students', s.studentsGroups, s.studentsHash, fetchStudents,
            s.setStudentsCache, s.setStudentsLoading, s.setStudentsError),
        ]);
      } finally {
        clearTimeout(networkTimer);
      }
    }

    let cancelled = false;
    void run()
      .catch((error) => {
        if (!cancelled) console.warn('Bootstrap: не удалось подготовить данные.', error);
      })
      .finally(() => {
        if (!cancelled) setFinishedAttempt(bootstrapRetry);
      });

    return () => {
      cancelled = true;
      cacheController.abort();
      controller.abort();
    };
  }, [bootstrapRetry]);

  if (allDataReady) return 'ready';
  return finishedAttempt === bootstrapRetry ? 'error' : 'loading';
}
