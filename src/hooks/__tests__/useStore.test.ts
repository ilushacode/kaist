import { describe, it, expect, beforeEach } from 'vitest';
import { useStore } from '../useStore';

beforeEach(async () => {
  await useStore.getState().resetAll();
});

describe('useStore', () => {
  describe('lessonTasks', () => {
    it('сохраняет задачи, восстанавливает и удаляет из памяти', async () => {
      const task = { id: '1', text: 'Решить задачи' };
      useStore.getState().setLessonTasks('3439', '19.11', [task]);
      useStore.getState().lessonTasks = {};
      await useStore.persist.rehydrate();
      expect(useStore.getState().lessonTasks['3439']['19.11']).toEqual([task]);
      expect(useStore.getState().lessonTasks['4191']).toBeUndefined();
      useStore.getState().setLessonTasks('3439', '19.11', []);
      await useStore.persist.rehydrate();
      expect(useStore.getState().lessonTasks).toEqual({});
    });
    it('удаляет старые заметки при миграции', () => {
      const migrated = useStore.persist.getOptions().migrate?.({ subjectNotes: { math: 'Текст' }, groups: ['3439'] }, 11);
      expect(migrated).toMatchObject({ lessonTasks: {}, groups: ['3439'] });
      expect(migrated).not.toHaveProperty('subjectNotes');
    });
  });
  describe('addGroup', () => {
    it('добавляет группу, если она есть в кэше', () => {
      useStore.setState({ scheduleGroups: { '3439': [] } });
      useStore.getState().addGroup('3439');
      expect(useStore.getState().groups).toContain('3439');
      expect(useStore.getState().selectedGroup).toBe('3439');
    });

    it('не добавляет группу не из кэша при requireKnown=true', () => {
      useStore.getState().addGroup('9999');
      expect(useStore.getState().groups).toEqual([]);
    });

    it('добавляет группу не из кэша при requireKnown=false', () => {
      useStore.getState().addGroup('9999', { requireKnown: false });
      expect(useStore.getState().groups).toContain('9999');
    });

    it('не добавляет короткую группу', () => {
      useStore.getState().addGroup('123', { requireKnown: false });
      expect(useStore.getState().groups).toEqual([]);
    });

    it('не дублирует группу', () => {
      useStore.setState({ scheduleGroups: { '3439': [] } });
      useStore.getState().addGroup('3439');
      useStore.getState().addGroup('3439');
      expect(useStore.getState().groups).toEqual(['3439']);
    });
  });

  describe('removeGroup', () => {
    it('удаляет группу', () => {
      useStore.getState().setSingleGroup('3439');
      useStore.getState().addGroup('4191', { requireKnown: false });
      useStore.getState().removeGroup('3439');
      expect(useStore.getState().groups).toEqual(['4191']);
      expect(useStore.getState().selectedGroup).toBe('4191');
    });
  });

  describe('selectGroup', () => {
    it('устанавливает выбранную группу', () => {
      useStore.getState().selectGroup('3439');
      expect(useStore.getState().selectedGroup).toBe('3439');
    });
  });

  describe('setSingleGroup', () => {
    it('устанавливает одну группу', () => {
      useStore.getState().setSingleGroup('3439');
      expect(useStore.getState().groups).toEqual(['3439']);
      expect(useStore.getState().selectedGroup).toBe('3439');
    });
    it('игнорирует короткий номер', () => {
      useStore.getState().setSingleGroup('12');
      expect(useStore.getState().groups).toEqual([]);
    });
  });

  describe('setScheduleCache', () => {
    it('устанавливает кэш расписания и снимает флаги', () => {
      useStore.setState({ scheduleLoading: true, scheduleError: true });
      useStore.getState().setScheduleCache({
        groups: { '3439': [] },
        contentHash: 'abc',
        updatedAt: '2025-01-01',
      });
      const state = useStore.getState();
      expect(state.scheduleGroups).toEqual({ '3439': [] });
      expect(state.scheduleHash).toBe('abc');
      expect(state.scheduleLoading).toBe(false);
      expect(state.scheduleError).toBe(false);
    });
  });

  describe('setExamsCache', () => {
    it('устанавливает кэш экзаменов и снимает флаги', () => {
      useStore.setState({ examsLoading: true, examsError: true });
      useStore.getState().setExamsCache({
        groups: { '3439': [] },
        contentHash: 'h1',
        updatedAt: '2026-10-24T00:00:00Z',
      });
      const state = useStore.getState();
      expect(state.examsGroups).toEqual({ '3439': [] });
      expect(state.examsHash).toBe('h1');
      expect(state.examsLoading).toBe(false);
      expect(state.examsError).toBe(false);
    });
  });

  describe('setStudentsCache', () => {
    it('устанавливает кэш студентов и снимает флаги', () => {
      useStore.setState({ studentsLoading: true, studentsError: true });
      useStore.getState().setStudentsCache({
        groups: {
          '3439': [{ student_id: 1, student: 'Иванов Иван', leader: false }],
        },
        contentHash: 'h2',
        updatedAt: '2026-10-24T00:00:00Z',
      });
      const state = useStore.getState();
      expect(Object.keys(state.studentsGroups)).toEqual(['3439']);
      expect(state.studentsHash).toBe('h2');
      expect(state.studentsLoading).toBe(false);
      expect(state.studentsError).toBe(false);
    });
  });

  describe('setTheme', () => {
    it('устанавливает тему', () => {
      useStore.getState().setTheme('dark');
      expect(useStore.getState().theme).toBe('dark');
    });
  });

  describe('retryBootstrap', () => {
    it('инкрементирует счётчик', () => {
      const before = useStore.getState().bootstrapRetry;
      useStore.getState().retryBootstrap();
      expect(useStore.getState().bootstrapRetry).toBe(before + 1);
    });
  });

  describe('resetAll', () => {
    it('чистит состояние и install-banner ключи', async () => {
      localStorage.setItem('install-banner-dismissed-until', '123');
      localStorage.setItem('install-banner-installed', '1');
      useStore.setState({
        groups: ['3439'],
        selectedGroup: '3439',
        scheduleGroups: { '3439': [] },
      });

      await useStore.getState().resetAll();

      expect(useStore.getState().groups).toEqual([]);
      expect(useStore.getState().selectedGroup).toBeNull();
      expect(useStore.getState().scheduleGroups).toEqual({});
      expect(localStorage.getItem('install-banner-dismissed-until')).toBeNull();
      expect(localStorage.getItem('install-banner-installed')).toBeNull();
    });
  });
});


describe('скрытые пары', () => {
  it('сохраняет скрытие отдельно для группы и восстанавливает после перезагрузки', async () => {
    useStore.getState().toggleLessonHidden('3439', 'series');
    useStore.getState().selectGroup('4191');
    expect(useStore.getState().hiddenLessons['4191']).toBeUndefined();
    useStore.getState().hiddenLessons = {};
    await useStore.persist.rehydrate();
    expect(useStore.getState().hiddenLessons['3439'].series).toBe(true);
    useStore.getState().toggleLessonHidden('3439', 'series');
    expect(useStore.getState().hiddenLessons).toEqual({});
  });
  it('мигрирует v10 и сбрасывает скрытие', async () => {
    expect(useStore.persist.getOptions().migrate?.({ subjectNotes: { '3439': { math: 'note' } } }, 10))
      .toMatchObject({ hiddenLessons: {}, lessonTasks: {} });
    useStore.getState().toggleLessonHidden('3439', 'series');
    await useStore.getState().resetAll();
    await useStore.persist.rehydrate();
    expect(useStore.getState().hiddenLessons).toEqual({});
  });
});

describe('параллельные вкладки', () => {
  const put = (state: object) => localStorage.setItem('kaist-app-v5', JSON.stringify(JSON.stringify({ state, version: 12 })));

  it('фоновое временное изменение не пишет настройки; операции читают свежий снимок ещё до storage события', async () => {
    useStore.getState().setSingleGroup('3439');
    put({ groups: ['3439', '43АБ'], selectedGroup: '43АБ', theme: 'dark', lessonTasks: {
      '43АБ': { math: [{id: 'remote', text: 'Из второй вкладки'}] },
    } });
    const old = localStorage.getItem('kaist-app-v5');
    useStore.getState().setScheduleLoading(true);
    expect(localStorage.getItem('kaist-app-v5')).toBe(old);
    expect(useStore.getState().selectedGroup).toBe('3439');
    useStore.getState().setLessonTasks('43АБ', 'math', (tasks) => [{id: 'local', text: 'Текущая вкладка'}, ...tasks]);
    expect(useStore.getState().lessonTasks['43АБ'].math.map((task) => task.id)).toEqual(['local','remote']);
    expect(useStore.getState().groups).toEqual(['3439','43АБ']);
    expect(useStore.getState().theme).toBe('dark');
    expect(useStore.getState().scheduleLoading).toBe(true);
    await useStore.persist.rehydrate();
    expect(useStore.getState().selectedGroup).toBe('43АБ');
  });

  it('синхронизирует удаление по storage событию, не возвращая удалённые задачи', () => {
    useStore.getState().setSingleGroup('K-4301');
    useStore.getState().setLessonTasks('K-4301', 'math', [{id: 'old', text: 'Удалили'}]);
    put({ groups: ['K-4301'], selectedGroup: 'K-4301', hiddenLessons: {'K-4301': {a: true}} });
    const newest = localStorage.getItem('kaist-app-v5');
    window.dispatchEvent(new StorageEvent('storage', { key: 'kaist-app-v5', storageArea: localStorage }));
    expect(useStore.getState().lessonTasks).toEqual({});
    expect(useStore.getState().hiddenLessons['K-4301']).toEqual({a:true});
    expect(localStorage.getItem('kaist-app-v5')).toBe(newest);
  });

  it('не превращает буквенную группу в совпадающую цифровую и не обрезает длинный ключ', () => {
    useStore.setState({scheduleGroups: {'3439': [], '3439А': []}});
    useStore.getState().addGroup('3439А');
    useStore.getState().addGroup('x3439!', {requireKnown: false});
    expect(useStore.getState().groups).toEqual(['3439А']);
    expect(useStore.getState().selectedGroup).toBe('3439А');
  });
});
