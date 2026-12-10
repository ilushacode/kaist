import { reportIncident } from '../utils/diagnostics';
import { create } from 'zustand';
import { persist, createJSONStorage, type StateStorage } from 'zustand/middleware';
import localforage from 'localforage';
import { hasGroupData } from '../utils/groupData';
import { normalizeGroupId } from '../utils/groupId';
import type {
  GroupExamRaw,
  GroupScheduleLesson,
  Student,
  Theme,
  Lesson,
} from '../types';

localforage.config({
  name: 'kaist-app',
  storeName: 'cache',
  description: 'KAIST app cache',
});

const STORAGE_KEY = 'kaist-app-v5';
const SCHEDULE_CACHE_KEY = 'kaist-schedule-cache';
const EXAMS_CACHE_KEY = 'kaist-exams-cache';
const STUDENTS_CACHE_KEY = 'kaist-students-cache';

// Новый слот: фоновая запись не меняет снимок, уже открытый в памяти.
const nextCacheKey = (legacyKey: string) => `${legacyKey}-next-v1`;


const INSTALL_BANNER_DISMISS_KEY = 'install-banner-dismissed-until';
const INSTALL_BANNER_INSTALLED_KEY = 'install-banner-installed';

interface ScheduleCache {
  groups: Record<string, GroupScheduleLesson[]>;
  contentHash: string | null;
  updatedAt: string | null;
}

interface ExamsCache {
  groups: Record<string, GroupExamRaw[]>;
  contentHash: string | null;
  updatedAt: string | null;
}

interface StudentsCache {
  groups: Record<string, Student[]>;
  contentHash: string | null;
  updatedAt: string | null;
}

export interface LessonTask { id: string; text: string }

export const getLessonTaskKey = (lesson: Lesson, date: Date): string =>
  JSON.stringify([
    `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`,
    lesson.seriesKey ?? [lesson.subject, lesson.type, lesson.time, lesson.teacher, lesson.room, lesson.building],
  ]);

const localStorageAdapter: StateStorage = {
  getItem: (name) => {
    try {
      const value = localStorage.getItem(name);
      if (!value) return null;
      const decoded: unknown = JSON.parse(value);
      return typeof decoded === 'string' ? decoded : value;
    } catch (error) {
      reportIncident('storage.read_failed', { operation: 'preferences', error });
      return null;
    }
  },
  // Persist is used for hydration only. Transient changes must never write an old snapshot.
  setItem: () => {},
  removeItem: (name) => {
    try {
      localStorage.removeItem(name);
    } catch {
      /* noop */
    }
  },
};

type CacheSection = 'schedule' | 'exams' | 'students';

const indexedDBAdapter = {
  getItem: async <T>(name: string, operation: CacheSection): Promise<T | null> => {
    try {
      const value = await localforage.getItem<T>(name);
      return value ?? null;
    } catch (error) {
      reportIncident('cache.read_failed', { operation, error });
      return null;
    }
  },
  setItem: async <T>(name: string, value: T, operation: CacheSection): Promise<void> => {
    try {
      await localforage.setItem(name, value);
    } catch (e) {
      reportIncident('cache.write_failed', { operation, error: e });
    }
  },
  removeItem: async (name: string): Promise<void> => {
    try {
      await localforage.removeItem(name);
    } catch (error) {
      reportIncident('storage.reset_failed', { operation: 'cache', error });
    }
  },
};

// Если новый снимок есть, старый большой файл даже не читаем.
async function readDatasetCache<T extends { groups: unknown }>(
  key: string, section: CacheSection, signal?: AbortSignal
): Promise<T | null> {
  const next = await indexedDBAdapter.getItem<T>(nextCacheKey(key), section);
  if (signal?.aborted) return null;
  if (next && hasGroupData(next.groups)) return next;
  const previous = await indexedDBAdapter.getItem<T>(key, section);
  if (!signal?.aborted && (next || (previous && !hasGroupData(previous.groups)))) {
    reportIncident('cache.invalid_snapshot', { operation: section });
  }
  return previous;
}

export interface StoreState {
  hiddenLessons: Record<string, Record<string, true>>;
  toggleLessonHidden: (group: string, seriesKey: string, hidden?: boolean) => boolean;
  lessonTasks: Record<string, Record<string, LessonTask[]>>;
  setLessonTasks: (group: string, key: string, tasks: LessonTask[] | ((current: LessonTask[]) => LessonTask[])) => boolean;
  groups: string[];
  selectedGroup: string | null;

  scheduleGroups: Record<string, GroupScheduleLesson[]>;
  scheduleHash: string | null;
  scheduleUpdatedAt: string | null;
  scheduleLoading: boolean;
  scheduleError: boolean;

  examsGroups: Record<string, GroupExamRaw[]>;
  examsHash: string | null;
  examsUpdatedAt: string | null;
  examsLoading: boolean;
  examsError: boolean;

  studentsGroups: Record<string, Student[]>;
  studentsHash: string | null;
  studentsUpdatedAt: string | null;
  studentsLoading: boolean;
  studentsError: boolean;

  bootstrapRetry: number;
  theme: Theme;
  _hasHydrated: boolean;

  setHasHydrated: (value: boolean) => void;
  addGroup: (number: string, options?: { requireKnown?: boolean }) => void;
  removeGroup: (number: string) => void;
  selectGroup: (number: string) => void;
  setSingleGroup: (number: string) => void;

  setScheduleCache: (payload: ScheduleCache, stageOnly?: boolean) => void;
  setExamsCache: (payload: ExamsCache, stageOnly?: boolean) => void;
  setStudentsCache: (payload: StudentsCache, stageOnly?: boolean) => void;

  loadHeavyCache: (signal?: AbortSignal) => Promise<void>;

  setScheduleLoading: (value: boolean) => void;
  setScheduleError: (value: boolean) => void;
  setExamsLoading: (value: boolean) => void;
  setExamsError: (value: boolean) => void;
  setStudentsLoading: (value: boolean) => void;
  setStudentsError: (value: boolean) => void;

  retryBootstrap: () => void;
  setTheme: (theme: Theme) => void;
  resetAll: () => Promise<void>;
}

const STORAGE_VERSION = 12;
type Preferences = Pick<StoreState, 'hiddenLessons' | 'lessonTasks' | 'groups' | 'selectedGroup' | 'theme'>;

const emptyPreferences = (): Preferences => ({
  hiddenLessons: {}, lessonTasks: {}, groups: [], selectedGroup: null, theme: 'auto',
});

function preferences(state: Partial<Preferences> | undefined): Preferences {
  return { ...emptyPreferences(), ...Object.fromEntries(
    Object.keys(emptyPreferences()).filter((key) => Object.hasOwn(state ?? {}, key))
      .map((key) => [key, state?.[key as keyof Preferences]]),
  ) };
}

export const useStore = create<StoreState>()(
  persist(
    (set, get) => {
      const commit = (operation: 'tasks' | 'hidden_lessons' | 'preferences', update: (current: Preferences) => Partial<Preferences> | null): boolean => {
        let next: Preferences;
        try {
          // A storage event can arrive *after* a click in this tab. The disk snapshot,
          // not the last rendered state, is authoritative when applying an operation.
          const raw = localStorage.getItem(STORAGE_KEY);
          const outer = raw === null ? null : JSON.parse(raw);
          const saved = typeof outer === 'string' ? JSON.parse(outer) : outer;
          if (saved && (typeof saved.state !== 'object' || saved.state === null ||
            typeof saved.version !== 'number' || saved.version > STORAGE_VERSION)) {
            reportIncident('storage.write_failed', { operation, reason: 'invalid_payload' });
            return false;
          }
          const previous = preferences(saved
            ? migrate(saved.state, saved.version)
            : undefined);
          const changes = update(previous);
          if (!changes) return false;
          next = { ...previous, ...changes };
          // Keep the existing on-disk format so an older running tab can still read it.
          localStorage.setItem(STORAGE_KEY, JSON.stringify(JSON.stringify({ state: next, version: STORAGE_VERSION })));
        } catch (error) {
          reportIncident('storage.write_failed', { operation, error });
          return false;
        }
        set(next);
        return true;
      };
      return {
      hiddenLessons: {},
      toggleLessonHidden: (rawGroup, seriesKey, hidden) => {
        const group = normalizeGroupId(rawGroup);
        if (!group || !seriesKey) return false;
        return commit('hidden_lessons', (state) => {
          const hiddenLessons = { ...state.hiddenLessons };
          const entries = { ...hiddenLessons[group] };
          if (hidden ?? !Object.hasOwn(entries, seriesKey)) {
            Object.defineProperty(entries, seriesKey, { value: true, enumerable: true, configurable: true, writable: true });
          } else delete entries[seriesKey];
          if (Object.keys(entries).length) hiddenLessons[group] = entries;
          else delete hiddenLessons[group];
          return { hiddenLessons };
        });
      },
      lessonTasks: {},
      setLessonTasks: (rawGroup, key, tasks) => {
        const group = normalizeGroupId(rawGroup);
        if (!group || !key) return false;
        return commit('tasks', (state) => {
          const lessonTasks = { ...state.lessonTasks };
          const entries = { ...lessonTasks[group] };
          const next = typeof tasks === 'function' ? tasks(Object.hasOwn(entries, key) ? entries[key] : []) : tasks;
          if (next.length) Object.defineProperty(entries, key, { value: next, enumerable: true, configurable: true, writable: true });
          else delete entries[key];
          if (Object.keys(entries).length) lessonTasks[group] = entries;
          else delete lessonTasks[group];
          return { lessonTasks };
        });
      },
      groups: [],
      selectedGroup: null,

      scheduleGroups: {},
      scheduleHash: null,
      scheduleUpdatedAt: null,
      scheduleLoading: false,
      scheduleError: false,

      examsGroups: {},
      examsHash: null,
      examsUpdatedAt: null,
      examsLoading: false,
      examsError: false,

      studentsGroups: {},
      studentsHash: null,
      studentsUpdatedAt: null,
      studentsLoading: false,
      studentsError: false,

      bootstrapRetry: 0,

      theme: 'auto',

      _hasHydrated: false,
      setHasHydrated: (value) => set({ _hasHydrated: value }),

      addGroup: (number, { requireKnown = true } = {}) => {
        const normalized = normalizeGroupId(number);
        if (!normalized || (requireKnown && !Object.hasOwn(get().scheduleGroups, normalized))) return;
        commit('preferences', ({ groups, selectedGroup }) => ({
          groups: groups.includes(normalized) ? groups : [...groups, normalized],
          selectedGroup: selectedGroup ?? normalized,
        }));
      },

      removeGroup: (number) => {
        const normalized = normalizeGroupId(number);
        if (!normalized) return;
        commit('preferences', ({ groups, selectedGroup }) => {
          const next = groups.filter((g) => g !== normalized);
          return { groups: next, selectedGroup: selectedGroup === normalized ? next[0] ?? null : selectedGroup };
        });
      },

      selectGroup: (number) => {
        const normalized = normalizeGroupId(number);
        if (normalized) commit('preferences', () => ({ selectedGroup: normalized }));
      },

      setSingleGroup: (number) => {
        const normalized = normalizeGroupId(number);
        if (normalized) commit('preferences', () => ({ groups: [normalized], selectedGroup: normalized }));
      },

      setScheduleCache: ({ groups, contentHash, updatedAt }, stageOnly = false) => {
        if (!stageOnly) set({
          scheduleGroups: groups ?? {},
          scheduleHash: contentHash ?? null,
          scheduleUpdatedAt: updatedAt ?? null,
          scheduleError: false,
          scheduleLoading: false,
        });
        void indexedDBAdapter.setItem(nextCacheKey(SCHEDULE_CACHE_KEY), {
          groups: groups ?? {},
          contentHash: contentHash ?? null,
          updatedAt: updatedAt ?? null,
        }, 'schedule');
      },

      setExamsCache: ({ groups, contentHash, updatedAt }, stageOnly = false) => {
        if (!stageOnly) set({
          examsGroups: groups ?? {},
          examsHash: contentHash ?? null,
          examsUpdatedAt: updatedAt ?? null,
          examsError: false,
          examsLoading: false,
        });
        void indexedDBAdapter.setItem(nextCacheKey(EXAMS_CACHE_KEY), {
          groups: groups ?? {},
          contentHash: contentHash ?? null,
          updatedAt: updatedAt ?? null,
        }, 'exams');
      },

      setStudentsCache: ({ groups, contentHash, updatedAt }, stageOnly = false) => {
        if (!stageOnly) set({
          studentsGroups: groups ?? {},
          studentsHash: contentHash ?? null,
          studentsUpdatedAt: updatedAt ?? null,
          studentsError: false,
          studentsLoading: false,
        });
        void indexedDBAdapter.setItem(nextCacheKey(STUDENTS_CACHE_KEY), {
          groups: groups ?? {},
          contentHash: contentHash ?? null,
          updatedAt: updatedAt ?? null,
        }, 'students');
      },

      loadHeavyCache: async (signal) => {
        const [schedule, exams, students] = await Promise.all([
          readDatasetCache<ScheduleCache>(SCHEDULE_CACHE_KEY, 'schedule', signal),
          readDatasetCache<ExamsCache>(EXAMS_CACHE_KEY, 'exams', signal),
          readDatasetCache<StudentsCache>(STUDENTS_CACHE_KEY, 'students', signal),
        ]);

        if (signal?.aborted) return;
        // Повторная загрузка не должна подменять уже полученные данные старым кэшем.
        set((state) => ({
          ...(!hasGroupData(state.scheduleGroups) && schedule && hasGroupData(schedule.groups)
            ? { scheduleGroups: schedule.groups, scheduleHash: schedule.contentHash,
                scheduleUpdatedAt: schedule.updatedAt, scheduleError: false, scheduleLoading: false }
            : {}),
          ...(!hasGroupData(state.examsGroups) && exams && hasGroupData(exams.groups)
            ? { examsGroups: exams.groups, examsHash: exams.contentHash,
                examsUpdatedAt: exams.updatedAt, examsError: false, examsLoading: false }
            : {}),
          ...(!hasGroupData(state.studentsGroups) && students && hasGroupData(students.groups)
            ? { studentsGroups: students.groups, studentsHash: students.contentHash,
                studentsUpdatedAt: students.updatedAt, studentsError: false, studentsLoading: false }
            : {}),
        }));
      },

      setScheduleLoading: (scheduleLoading) =>
        set({ scheduleLoading: Boolean(scheduleLoading) }),
      setScheduleError: (scheduleError) =>
        set({ scheduleError: Boolean(scheduleError) }),
      setExamsLoading: (examsLoading) =>
        set({ examsLoading: Boolean(examsLoading) }),
      setExamsError: (examsError) => set({ examsError: Boolean(examsError) }),
      setStudentsLoading: (studentsLoading) =>
        set({ studentsLoading: Boolean(studentsLoading) }),
      setStudentsError: (studentsError) =>
        set({ studentsError: Boolean(studentsError) }),

      retryBootstrap: () => set({ bootstrapRetry: get().bootstrapRetry + 1 }),

      setTheme: (theme) => {
        if (!commit('preferences', () => ({ theme }))) return;
        try {
          localStorage.setItem('theme', theme);
        } catch (error) {
          reportIncident('storage.write_failed', { operation: 'preferences', error });
        }
      },

      resetAll: async () => {
        set({
          hiddenLessons: {},
          lessonTasks: {},
          groups: [],
          selectedGroup: null,
          scheduleGroups: {},
          scheduleHash: null,
          scheduleUpdatedAt: null,
          scheduleLoading: false,
          scheduleError: false,
          examsGroups: {},
          examsHash: null,
          examsUpdatedAt: null,
          examsLoading: false,
          examsError: false,
          studentsGroups: {},
          studentsHash: null,
          studentsUpdatedAt: null,
          studentsLoading: false,
          studentsError: false,
          bootstrapRetry: 0,
          theme: 'auto',
        });


        try {
          localStorage.removeItem(STORAGE_KEY);
          localStorage.removeItem('theme');
          localStorage.removeItem(INSTALL_BANNER_DISMISS_KEY);
          localStorage.removeItem(INSTALL_BANNER_INSTALLED_KEY);
        } catch (error) {
          reportIncident('storage.reset_failed', { operation: 'preferences', error });
        }
        await Promise.all([
          indexedDBAdapter.removeItem(SCHEDULE_CACHE_KEY),
          indexedDBAdapter.removeItem(nextCacheKey(SCHEDULE_CACHE_KEY)),
          indexedDBAdapter.removeItem(EXAMS_CACHE_KEY),
          indexedDBAdapter.removeItem(nextCacheKey(EXAMS_CACHE_KEY)),
          indexedDBAdapter.removeItem(STUDENTS_CACHE_KEY),
          indexedDBAdapter.removeItem(nextCacheKey(STUDENTS_CACHE_KEY)),
          indexedDBAdapter.removeItem(STORAGE_KEY),
        ]);

      },
      };
    },
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorageAdapter),
      version: STORAGE_VERSION,
      merge: (saved, state) => ({ ...state, ...preferences(saved as Partial<Preferences> | undefined) }),
      partialize: (s) => ({
        hiddenLessons: s.hiddenLessons,
        lessonTasks: s.lessonTasks,
        groups: s.groups,
        selectedGroup: s.selectedGroup,
        theme: s.theme,
      }) as Partial<StoreState>,
      onRehydrateStorage: () => (state, error) => {
        if (error) reportIncident('storage.read_failed', { operation: 'preferences', error });
        if (state) state.setHasHydrated(true);
        else queueMicrotask(() => useStore.setState({ _hasHydrated: true }));
      },
      migrate,
    }
  )
);

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if ((event.key === STORAGE_KEY || event.key === null) && event.storageArea === window.localStorage) {
      void useStore.persist.rehydrate();
    }
  });
}

function migrate(persisted: unknown, version: number) {
  const p = persisted as Partial<StoreState> & {
    scheduleCache?: unknown;
    lastFetchedAt?: unknown;
  };
  if (version < 11 && p) p.hiddenLessons = {};
  // v12: задачи относятся к конкретной дате пары, старые заметки удаляются.
  if (version < 12 && p) {
    p.lessonTasks = {};
    delete (p as { subjectNotes?: unknown }).subjectNotes;
  }
  if (version < 2 && p?.groups) {
    p.groups = p.groups.map((g: unknown) =>
      typeof g === 'string' ? g : (g as { number?: string })?.number ?? ''
    );
  }
  if (version < 3 && p) {
    delete p.scheduleCache;
    delete p.lastFetchedAt;
  }
  if (version < 5 && p) {
    delete (p as { scheduleGroups?: unknown }).scheduleGroups;
    delete (p as { scheduleHash?: unknown }).scheduleHash;
    delete (p as { scheduleUpdatedAt?: unknown }).scheduleUpdatedAt;
    delete (p as { examsGroups?: unknown }).examsGroups;
    delete (p as { examsHash?: unknown }).examsHash;
    delete (p as { examsUpdatedAt?: unknown }).examsUpdatedAt;
  }
  if (version < 6 && p?.groups) {
    p.groups = p.groups
      .map((g: unknown) => normalizeGroupId(g))
      .filter((g): g is string => g !== null);
    if (p.selectedGroup && !p.groups.includes(p.selectedGroup)) {
      p.selectedGroup = p.groups[0] ?? null;
    }
  }
  if (version < 8 && p) {
    delete (p as { scheduleGroups?: unknown }).scheduleGroups;
    delete (p as { scheduleHash?: unknown }).scheduleHash;
    delete (p as { scheduleUpdatedAt?: unknown }).scheduleUpdatedAt;
    delete (p as { examsGroups?: unknown }).examsGroups;
    delete (p as { examsHash?: unknown }).examsHash;
    delete (p as { examsUpdatedAt?: unknown }).examsUpdatedAt;
    delete (p as { studentsGroups?: unknown }).studentsGroups;
    delete (p as { studentsHash?: unknown }).studentsHash;
    delete (p as { studentsUpdatedAt?: unknown }).studentsUpdatedAt;
    delete (p as { adsRaw?: unknown }).adsRaw;
    delete (p as { adsHash?: unknown }).adsHash;
    delete (p as { adsUpdatedAt?: unknown }).adsUpdatedAt;
  }
  // v9: реклама переехала на AdFox, локальный кэш объявлений больше не нужен.
  if (p) {
    delete (p as { adsRaw?: unknown }).adsRaw;
    delete (p as { adsHash?: unknown }).adsHash;
    delete (p as { adsUpdatedAt?: unknown }).adsUpdatedAt;
  }
  return p as StoreState;
}
