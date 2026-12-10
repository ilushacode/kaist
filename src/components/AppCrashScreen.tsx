import { ErrorIllustration } from './DataLoadError';
import { SupportCode } from './SupportCode';

export function AppCrashScreen() {
  return (
    <main className="data-load-error">
      <ErrorIllustration />
      <h1 className="data-load-error__title" role="alert">Не удалось открыть КАИСТ</h1>
      <button type="button" className="data-load-error__action" onClick={() => location.reload()}>
        Повторить
      </button>
      <SupportCode />
    </main>
  );
}
