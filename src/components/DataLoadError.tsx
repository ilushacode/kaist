import { SupportCode } from './SupportCode';
import '../styles/DataLoadError.css';

const IMAGE_SRC = `${import.meta.env.BASE_URL}images/goose_error.webp`;

export function ErrorIllustration() {
  return <img className="data-load-error__image" src={IMAGE_SRC} alt="" decoding="async" />;
}

interface DataLoadErrorProps {
  title: string;
  onRetry: () => void;
}

export function DataLoadError({ title, onRetry }: DataLoadErrorProps) {
  return (
    <div className="data-load-error">
      <ErrorIllustration />
      <div role="alert">
        <h2 className="data-load-error__title">{title}</h2>
      </div>
      <button type="button" className="data-load-error__action" onClick={onRetry}>
        Повторить
      </button>
      <p className="data-load-error__help">
        Попробуйте без VPN или в другой сети.
      </p>
      <SupportCode />
    </div>
  );
}
