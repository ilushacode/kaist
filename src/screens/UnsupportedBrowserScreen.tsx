import { SupportCode } from '../components/SupportCode';
import { ErrorIllustration } from '../components/DataLoadError';
import { TELEGRAM_CHANNEL } from '../config';

const SUPPORT_URL = `https://t.me/${TELEGRAM_CHANNEL}?direct`;

export function UnsupportedBrowserScreen() {
  return (
    <main className="data-load-error">
      <ErrorIllustration />
      <div role="alert">
        <h1 className="data-load-error__title">Не удалось открыть КАИСТ</h1>
      </div>
      <a className="data-load-error__action" href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">
        Написать в поддержку
      </a>
      <p className="data-load-error__help">Попробуйте Chrome или Safari.</p>
      <SupportCode />
    </main>
  );
}
