import '../styles/DataLoadError.css';

const IMAGE_SRC = `${import.meta.env.BASE_URL}images/goose_error.webp`;

interface DataLoadErrorProps {
  title: string;
  description?: string;
  onRetry: () => void;
}

export function DataLoadError({ title, description, onRetry }: DataLoadErrorProps) {
  return (
    <div className="data-load-error">
      <img className="data-load-error__image" src={IMAGE_SRC} alt="" decoding="async" />
      <div role="alert">
        <h2 className="data-load-error__title">{title}</h2>
        {description && <p className="data-load-error__description">{description}</p>}
      </div>
      <button type="button" className="data-load-error__retry" onClick={onRetry}>
        Повторить
      </button>
      <div className="data-load-error__help">
        <p>Если не помогло, можно:</p>
        <ul>
          <li>Выключить VPN, если он включён.</li>
          <li>Подключиться к другой сети, например переключиться с Wi-Fi на мобильный интернет.</li>
        </ul>
      </div>
    </div>
  );
}
