import { afterEach, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AppErrorBoundary } from '../AppCrashScreen';
import { setIncidentSink } from '../../utils/diagnostics';

afterEach(() => setIncidentSink());

it('показывает экран восстановления при сбое React и отправляет класс ошибки без её текста', () => {
  const sink = vi.fn();
  setIncidentSink(sink);
  function BrokenView(): never { throw new TypeError('Private validation detail'); }
  render(<AppErrorBoundary><BrokenView /></AppErrorBoundary>, { onCaughtError: () => undefined });
  expect(screen.getByRole('heading', { name: 'Не удалось открыть КАИСТ' })).toBeVisible();
  expect(screen.getByText('Код для поддержки:')).toBeVisible();
  expect(sink).toHaveBeenCalledWith(expect.objectContaining({
    code: 'app.react_error', details: expect.objectContaining({ error: 'TypeError' }),
  }));
  expect(JSON.stringify(sink.mock.calls)).not.toContain('Private validation detail');
});
