import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isStandaloneMode } from '../../utils/pwa';
import { InstallBanner } from '../InstallBannerComponent';

vi.mock('../../utils/pwa', () => ({ isStandaloneMode: vi.fn() }));

describe('InstallBanner dismissal', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    localStorage.setItem('install-banner-dismissed-until', String(Date.now() + 1000));
  });

  afterEach(() => vi.useRealTimers());

  it('не показывает установку в standalone после окончания паузы', () => {
    vi.mocked(isStandaloneMode).mockReturnValue(true);
    render(<InstallBanner />);
    act(() => vi.advanceTimersByTime(1100));
    expect(screen.queryByText('Установите приложение')).not.toBeInTheDocument();
  });

  it('не показывает установку после окончания паузы, если приложение уже установлено', () => {
    vi.mocked(isStandaloneMode).mockReturnValue(false);
    localStorage.setItem('install-banner-installed', '1');
    render(<InstallBanner />);
    act(() => vi.advanceTimersByTime(1100));
    expect(screen.queryByText('Установите приложение')).not.toBeInTheDocument();
  });

  it('возвращает баннер в обычной вкладке по истечении паузы', () => {
    vi.mocked(isStandaloneMode).mockReturnValue(false);
    render(<InstallBanner />);
    expect(screen.queryByText('Установите приложение')).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1100));
    expect(screen.getByText('Установите приложение')).toBeInTheDocument();
  });
});
