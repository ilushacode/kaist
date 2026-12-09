import type { SupportIssue } from '../utils/browserSupport';
import { TELEGRAM_CHANNEL } from '../config';
import '../styles/DataLoadError.css';

interface UnsupportedBrowserScreenProps {
  issues: SupportIssue[];
}

const ISSUE_LABELS: Record<SupportIssue, string> = {
  indexeddb: 'Не удаётся сохранить данные на устройстве',
  localstorage: 'Браузер не даёт сохранить настройки',
  serviceworker: 'Фоновые функции недоступны',
  cachestorage: 'Кэш браузера недоступен',
  fetch: 'Браузер не может загружать данные',
  quota: 'Браузер не выделил место для данных',
};

const SUPPORT_URL = `https://t.me/${TELEGRAM_CHANNEL}?direct`;

export function UnsupportedBrowserScreen({ issues }: UnsupportedBrowserScreenProps) {
  return (
    <main className="data-load-error">
      <div role="alert">
        <h1 className="data-load-error__title">Не удалось открыть КАИСТ</h1>
      </div>
      <p className="data-load-error__help">Попробуйте обычную вкладку Chrome или Safari.</p>
      <a className="data-load-error__action" href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">
        Написать в поддержку
      </a>
      {issues.length > 0 && (
        <details className="data-load-error__details">
          <summary>Почему не открывается?</summary>
          <ul>{issues.map((issue) => <li key={issue}>{ISSUE_LABELS[issue]}</li>)}</ul>
        </details>
      )}
    </main>
  );
}
