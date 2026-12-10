import { Component, type ReactNode } from 'react';
import { reportIncident } from '../utils/diagnostics';
import { ErrorIllustration } from './DataLoadError';
import { SupportCode } from './SupportCode';

export function AppCrashScreen() {
  return (
    <main className="data-load-error">
      <ErrorIllustration />
      <div role="alert"><h1 className="data-load-error__title">Не удалось открыть КАИСТ</h1></div>
      <button type="button" className="data-load-error__action" onClick={() => location.reload()}>
        Повторить
      </button>
      <SupportCode />
    </main>
  );
}

export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch(error: unknown) {
    reportIncident('app.react_error', { error });
  }

  render() {
    return this.state.failed ? <AppCrashScreen /> : this.props.children;
  }
}
