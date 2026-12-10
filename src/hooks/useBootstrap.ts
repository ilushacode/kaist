import { useEffect, useRef, useState } from 'react';
import { useStore } from './useStore';
import { fetchHashes, type AppHashes } from '../api/hash';
import { fetchSchedule, fetchExams, fetchStudents, type DataResult } from '../api/data';
import { HttpError } from '../api/client';
import { DATA_DOWNLOAD_TIMEOUT_MS } from '../config';
import { reportIncident, type FailureReason } from '../utils/diagnostics';
import { hasGroupData } from '../utils/groupData';

const CACHE_LOAD_TIMEOUT_MS = 10_000;
const HASH_TIMEOUT_MS = 5_000;

type Failure = 'error' | 'timeout';
type BootstrapStatus = 'loading' | 'ready' | Failure;
type FailureCode = FailureReason;
type FailureRecord = { section: keyof AppHashes | 'hash'; code: FailureCode };

class InvalidDatasetError extends Error {}

function failureCode(error: unknown): FailureCode {
  if (error instanceof HttpError) return `http_${error.status}`;
  if (error instanceof SyntaxError || error instanceof InvalidDatasetError) return 'invalid_payload';
  if (typeof error === 'object' && error !== null && 'name' in error) {
    if (error.name === 'TimeoutError') return 'timeout';
    if (error.name === 'AbortError') return 'aborted';
    if (error.name === 'TypeError') return 'transport';
  }
  return 'unexpected';
}

function reportFailures(
  mode: 'blocked' | 'background',
  failures: FailureRecord[],
  context: { cache: 'none' | 'partial' | 'full'; elapsedMs: number; attempt?: number },
) {
  if (failures.length) reportIncident(mode === 'blocked' ? 'bootstrap.blocked' : 'refresh.failed', {
    ...context,
    failures: Object.fromEntries(failures.map(({ section, code }) => [section, code])),
  });
}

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

    const started = performance.now();
    const elapsed = () => performance.now() - started;

    async function run() {
      const firstAttempt = !cacheChecked.current;
      if (firstAttempt) {
        const cacheTimer = setTimeout(() => {
          reportIncident('cache.read_timeout', { elapsedMs: elapsed() });
          cacheController.abort();
        }, CACHE_LOAD_TIMEOUT_MS);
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

      const cache = scheduleCached && examsCached && studentsCached ? 'full' : haveCache ? 'partial' : 'none';

      useStore.setState({
        scheduleLoading: !scheduleCached, scheduleError: false,
        examsLoading: !examsCached, examsError: false,
        studentsLoading: !studentsCached, studentsError: false,
      });

      // Хэши нужны только для проверки сохранённых разделов.
      // Скачивание недостающих файлов не ждёт ответа от /api/hash.
      const background: Promise<FailureRecord | null>[] = [];
      const required: Promise<FailureRecord | null>[] = [];
      const hashes = haveCache
        ? fetchHashes({ signal, timeout: HASH_TIMEOUT_MS }).then(
            (value) => ({ value, failure: null }),
            (error: unknown) => ({
              value: null,
              failure: { section: 'hash', code: failureCode(error) } satisfies FailureRecord,
            }),
          )
        : Promise.resolve({ value: null, failure: null });

      const update = <T>(
        section: keyof AppHashes,
        cached: boolean,
        localHash: string | null,
        fetchData: (options: { signal: AbortSignal; timeout: number }) => Promise<DataResult<T>>,
        save: (data: DataResult<T>, stageOnly?: boolean) => void,
        setLoading: (value: boolean) => void,
        setError: (value: boolean) => void,
      ) => {
        const task = async (): Promise<FailureRecord | null> => {
          try {
            const serverHash = cached ? (await hashes).value?.[section] : null;
            if (signal.aborted || (cached && (!serverHash || serverHash === localHash))) return null;

            const data = await fetchData({ signal, timeout: DATA_DOWNLOAD_TIMEOUT_MS });
            if (signal.aborted) return null;
            if (!hasGroupData(data.groups)) throw new InvalidDatasetError();

            // Уже открытые данные не меняем; отсутствующий раздел можно показать сразу.
            // /api/hash отдаёт версию gzip-объекта, а meta.contentHash — хэш его JSON.
            // Для следующей проверки запоминаем версию из того же источника.
            save({ ...data, contentHash: serverHash ?? data.contentHash ?? null }, cached);
            return null;
          } catch (error) {
            if (signal.aborted) return null;
            if (!cached) setError(true);
            return { section, code: failureCode(error) };
          } finally {
            if (!signal.aborted && !cached) setLoading(false);
          }
        };
        const work = task();
        (cached ? background : required).push(work);
      };

      update('schedule', scheduleCached, s.scheduleHash, fetchSchedule,
        s.setScheduleCache, s.setScheduleLoading, s.setScheduleError);
      update('exams', examsCached, s.examsHash, fetchExams,
        s.setExamsCache, s.setExamsLoading, s.setExamsError);
      update('students', studentsCached, s.studentsHash, fetchStudents,
        s.setStudentsCache, s.setStudentsLoading, s.setStudentsError);

      // Ошибки того, что не мешает входу, не откладывают экран ошибки.
      const collect = (results: (FailureRecord | null)[]) =>
        results.filter((result): result is FailureRecord => result !== null);
      void Promise.all([hashes.then(({ failure }) => failure), ...background]).then((results) => {
        if (!signal.aborted) reportFailures('background', collect(results), { cache, elapsedMs: elapsed() });
      });

      const failures = collect(await Promise.all(required));
      if (!signal.aborted) {
        reportFailures('blocked', failures, { cache, elapsedMs: elapsed(), attempt: retry + 1 });
        if (retry > 0 && !failures.length) reportIncident('bootstrap.recovered', {
          cache, elapsedMs: elapsed(), attempt: retry + 1,
        });
        setFinished({ retry, failure: failures.some(({ code }) => code === 'timeout') ? 'timeout' : 'error' });
      }
    }

    void run().catch((error: unknown) => {
      if (!signal.aborted) {
        reportIncident('bootstrap.blocked', {
          failures: { bootstrap: failureCode(error) }, elapsedMs: elapsed(), attempt: retry + 1,
        });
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
