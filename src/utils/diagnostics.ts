/** События фронтенда для диагностики, не аналитики. Здесь только технические поля. */
const catalog = {
  'bootstrap.blocked': ['warn', 'Вход заблокирован: нет обязательных данных'],
  'bootstrap.recovered': ['warn', 'Доступ к приложению восстановлен после повтора'],
  'cache.read_timeout': ['warn', 'Не дождались локального кэша'],
  'cache.read_failed': ['warn', 'Чтение локального кэша не удалось'],
  'cache.write_failed': ['warn', 'Кэш не сохранился на следующий запуск'],
  'cache.invalid_snapshot': ['warn', 'Некорректный снимок кэша пропущен'],
  'refresh.failed': ['warn', 'Фоновое обновление отложено, открыт прежний кэш'],
  'browser.unsupported': ['warn', 'Браузер не прошёл проверку совместимости'],
  'browser.probe_failed': ['warn', 'Проверка возможностей браузера завершилась ошибкой'],
  'storage.read_failed': ['warn', 'Пользовательские настройки не удалось прочитать'],
  'storage.write_failed': ['warn', 'Локальные изменения не сохранились'],
  'storage.reset_failed': ['warn', 'Хранилище не удалось очистить'],
  'schedule.group_missing': ['warn', 'Выбранной группы нет в загруженном расписании'],
  'clipboard.failed': ['warn', 'Копирование в буфер не удалось'],
  'pwa.register_failed': ['warn', 'Service Worker не зарегистрировался'],
  'pwa.update_failed': ['warn', 'Проверка или применение обновления PWA не удались'],
  'pwa.update_timeout': ['warn', 'Обновление не применилось до истечения времени ожидания'],
  'pwa.install_failed': ['warn', 'Диалог установки PWA не открылся'],
  'reset.failed': ['warn', 'Сброс приложения завершился ошибкой'],
  'analytics.failed': ['warn', 'Статистика запуска не отправлена'],
  'app.url_cleanup_failed': ['warn', 'Не удалось очистить служебные параметры адреса'],
  'app.boot_failed': ['error', 'Не удалось запустить интерфейс'],
  'app.react_error': ['error', 'Ошибка отрисовки React'],
  'app.react_recovered': ['warn', 'React восстановился после ошибки отрисовки'],
  'app.js_error': ['error', 'Необработанная ошибка JavaScript'],
  'app.unhandled_rejection': ['error', 'Необработанный отказ Promise'],
  'app.resource_failed': ['error', 'Не удалось загрузить ресурс приложения'],
  'console.error': ['error', 'Не классифицированная ошибка приложения'],
  'console.warn': ['warn', 'Не классифицированное предупреждение приложения'],
} as const;

export type IncidentCode = keyof typeof catalog;
export type FailureReason =
  'transport' | 'timeout' | 'aborted' | 'invalid_payload' | 'unexpected' | `http_${number}`;
type Dataset = 'schedule' | 'exams' | 'students';
type Operation =
  'tasks' | 'hidden_lessons' | 'preferences' | 'schedule' | 'exams' | 'students' |
  'cache' | 'all' | 'user_data' | 'cache_storage' | 'version_stamp' | 'register' |
  'check_update' | 'activate' | 'install' | 'clipboard' | 'analytics';
type Capability = 'indexeddb' | 'localstorage' | 'serviceworker' | 'cachestorage' | 'fetch' | 'quota';
type CacheSource = 'none' | 'partial' | 'full';
interface IncidentContext {
  operation?: Operation;
  reason?: FailureReason;
  failures?: Partial<Record<Dataset | 'hash' | 'bootstrap', FailureReason>>;
  elapsedMs?: number;
  attempt?: number;
  cache?: CacheSource;
  issues?: readonly Capability[];
  resource?: 'script' | 'stylesheet' | 'image' | 'font' | 'other';
  error?: unknown;
}

export interface Incident {
  code: IncidentCode;
  label: string;
  level: 'warn' | 'error';
  details: Record<string, string | number>;
  stack: string;
}

const safeErrorNames = new Set([
  'Error', 'TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'URIError',
  'SecurityError', 'QuotaExceededError', 'AbortError', 'TimeoutError', 'InvalidStateError',
  'NotAllowedError', 'NotSupportedError', 'NetworkError', 'DataError', 'UnknownError',
]);

/** Только координаты своих файлов сборки; не пересылаем сообщения ошибок, URL и данные. */
function errorInfo(error: unknown): { name?: string; stack: string } {
  try {
    if (!error || typeof error !== 'object') return { stack: '' };
    const { name, stack } = error as { name?: unknown; stack?: unknown };
    const frames: string[] = [];
    if (typeof stack === 'string') {
      for (const line of stack.slice(0, 8000).split('\n')) {
        const match = /(?:^\s*at\s+.*?|^\S*@)(https?:\/\/[^\s()/]+)(\/assets\/[A-Za-z0-9._-]+\.m?js):(\d{1,8}):(\d{1,8})\)?$/.exec(line);
        if (!match || match[1] !== location.origin) continue;
        const frame = `${match[2]}:${match[3]}:${match[4]}`;
        if (!frames.includes(frame)) frames.push(frame);
        if (frames.length === 4) break;
      }
    }
    return {
      name: typeof name === 'string' && safeErrorNames.has(name) ? name : undefined,
      stack: frames.join('\n'),
    };
  } catch {
    return { stack: '' };
  }
}

let sink: ((event: Incident) => void) | undefined;
const early: Incident[] = [];
export function setIncidentSink(next?: (event: Incident) => void): void {
  sink = next;
  if (next) for (const event of early.splice(0)) next(event);
  else early.length = 0;
}

export function reportIncident(code: IncidentCode, context: IncidentContext = {}): void {
  try {
    const [level, label] = catalog[code];
    const { name, stack } = errorInfo(context.error);
    const details: Incident['details'] = {};
    if (context.operation) details.operation = context.operation;
    if (context.reason) details.reason = context.reason;
    if (context.cache) details.cache = context.cache;
    if (context.issues?.length) details.issues = context.issues.join(',');
    if (context.resource) details.resource = context.resource;
    if (Number.isFinite(context.elapsedMs)) details.elapsed_ms = Math.round(context.elapsedMs!);
    if (Number.isSafeInteger(context.attempt)) details.attempt = context.attempt!;
    for (const section of ['schedule', 'exams', 'students', 'hash', 'bootstrap'] as const) {
      const reason = context.failures?.[section];
      if (reason) details[section] = reason;
    }
    if (name) details.error = name;
    if (stack) details.frame = stack.split('\n')[0];

    const event = { code, label, level, details, stack };
    if (sink) sink(event);
    else {
      if (early.length >= 12) early.shift();
      early.push(event);
    }
  } catch {
    // Диагностика не должна становиться причиной сбоя интерфейса.
  }
}
