import { useEffect, useRef, useState } from 'react';
import { useStore } from './useStore';
import { fetchHashes, type AppHashes } from '../api/hash';
import { fetchSchedule, fetchExams, fetchStudents, type DataResult } from '../api/data';
import { isCancelError } from '../api/client';
import { DATA_DOWNLOAD_TIMEOUT_MS } from '../config';
import { hasGroupData } from '../utils/groupData';

const CACHE_LOAD_TIMEOUT_MS = 10_000;
const HASH_TIMEOUT_MS = 5_000;

type Failure = 'error' | 'timeout';
type BootstrapStatus = 'loading' | 'ready' | Failure;
type Result = Failure | null;

const isTimeout = (error: unknown) =>
  typeof error === 'object' && error !== null && 'name' in error && error.name === 'TimeoutError';

export default function useBootstrap(): BootstrapStatus {
  const hydrated = useStore((s) => s._hasHydrated);
  const retry = useStore((s) => s.bootstrapRetry);
  const allDataReady = useStore((s) =>
    hasGroupData(s.scheduleGroups) && hasGroupData(s.examsGroups) && hasGroupData(s.studentsGroups)
  );
  const cacheChecked = useRef(false);
  const [finished, setFinished] = useState<{ retry: number; failure: Failure } | null>(null);

  useEffect(() => {
    if (!hydrated) return;
    const controller = new AbortController();
    const cacheController = new AbortController();
    const { signal } = controller;

    async function run() {
      const firstAttempt = !cacheChecked.current;
      if (firstAttempt) {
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
        cacheChecked.current = true;
      }

      const s = useStore.getState();
      const scheduleCached = hasGroupData(s.scheduleGroups);
      const examsCached = hasGroupData(s.examsGroups);
      const studentsCached = hasGroupData(s.studentsGroups);
      const haveCache = scheduleCached || examsCached || studentsCached;

      useStore.setState({
        scheduleLoading: !scheduleCached, scheduleError: false,
        examsLoading: !examsCached, examsError: false,
        studentsLoading: !studentsCached, studentsError: false,
      });

      // Хэши нужны только для проверки сохранённых разделов.
      // Скачивание недостающих файлов не ждёт ответа от /api/hash.
      const hashes = haveCache
        ? fetchHashes({ signal, timeout: HASH_TIMEOUT_MS }).catch((error: unknown) => {
            if (!isCancelError(error)) console.warn('Bootstrap: /api/hash недоступен.', error);
            return null;
          })
        : Promise.resolve(null);

      const required: Promise<Result>[] = [];
      const update = <T>(
        section: keyof AppHashes,
        cached: boolean,
        localHash: string | null,
        fetchData: (options: { signal: AbortSignal; timeout: number }) => Promise<DataResult<T>>,
        save: (data: DataResult<T>, stageOnly?: boolean) => void,
        setLoading: (value: boolean) => void,
        setError: (value: boolean) => void,
      ) => {
        const task = async (): Promise<Result> => {
          try {
            const serverHash = cached ? (await hashes)?.[section] : null;
            if (signal.aborted || (cached && (!serverHash || serverHash === localHash))) return null;

            const data = await fetchData({ signal, timeout: DATA_DOWNLOAD_TIMEOUT_MS });
            if (signal.aborted) return null;
            if (!hasGroupData(data.groups)) throw new Error('Empty or invalid data');

            // Уже открытые данные не меняем; отсутствующий раздел можно показать сразу.
            save({ ...data, contentHash: data.contentHash ?? serverHash ?? null }, cached);
            return null;
          } catch (error) {
            if (signal.aborted) return null;
            console.warn(`Bootstrap: /data/${section} недоступен.`, error);
            if (!cached) setError(true);
            return isTimeout(error) ? 'timeout' : 'error';
          } finally {
            if (!signal.aborted && !cached) setLoading(false);
          }
        };
        const work = task();
        if (!cached) required.push(work);
      };

      update('schedule', scheduleCached, s.scheduleHash, fetchSchedule,
        s.setScheduleCache, s.setScheduleLoading, s.setScheduleError);
      update('exams', examsCached, s.examsHash, fetchExams,
        s.setExamsCache, s.setExamsLoading, s.setExamsError);
      update('students', studentsCached, s.studentsHash, fetchStudents,
        s.setStudentsCache, s.setStudentsLoading, s.setStudentsError);

      // Фоновые обновления не удерживают лоадер и не откладывают сообщение об ошибке.
      const results = await Promise.all(required);
      if (!signal.aborted) {
        setFinished({ retry, failure: results.includes('timeout') ? 'timeout' : 'error' });
      }
    }

    void run().catch((error: unknown) => {
      if (!signal.aborted) {
        console.warn('Bootstrap: не удалось подготовить данные.', error);
        setFinished({ retry, failure: 'error' });
      }
    });

    return () => {
      controller.abort();
      cacheController.abort();
    };
  }, [hydrated, retry]);

  if (allDataReady) return 'ready';
  return finished?.retry === retry ? finished.failure : 'loading';
}
