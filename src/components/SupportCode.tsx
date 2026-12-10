import { getOrCreateDeviceId } from '../utils/deviceId';

export function SupportCode() {
  return (
    <p className="data-load-error__help">
      Код для поддержки: <code>{getOrCreateDeviceId()}</code>
    </p>
  );
}
