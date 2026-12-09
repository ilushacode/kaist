import '../styles/DataLoadError.css';

interface DataLoadErrorProps {
  title: string;
  onRetry: () => void;
}

export function DataLoadError({ title, onRetry }: DataLoadErrorProps) {
  return (
    <div className="data-load-error">
      <div role="alert"><h2 className="data-load-error__title">{title}</h2></div>
      <button type="button" className="data-load-error__action" onClick={onRetry}>
        Повторить
      </button>
      <p className="data-load-error__help">
        Не помогло? Отключите VPN или попробуйте другую сеть.
      </p>
    </div>
  );
}
