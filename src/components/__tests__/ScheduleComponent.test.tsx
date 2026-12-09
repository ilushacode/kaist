import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ScheduleComponent } from '../ScheduleComponent';
import { useStore } from '../../hooks/useStore';

vi.mock('../../hooks/useStore', () => ({ useStore: vi.fn() }));

const selectedDate = new Date(2026, 11, 9);
const retryBootstrap = vi.fn();

function mockStore(scheduleError: boolean) {
  const state = {
    selectedGroup: '3439',
    scheduleGroups: {},
    scheduleLoading: false,
    scheduleError,
    retryBootstrap,
  };
  vi.mocked(useStore).mockImplementation((selector) => selector?.(state as never));
}

describe('ScheduleComponent', () => {
  it('отделяет ошибку загрузки от дня без пар и позволяет повторить запрос', () => {
    mockStore(true);
    render(<ScheduleComponent selectedDate={selectedDate} />);

    expect(screen.getByText('Не удалось загрузить расписание')).toBeInTheDocument();
    expect(screen.queryByText('Сегодня нет пар')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(retryBootstrap).toHaveBeenCalledTimes(1);
  });

  it('не показывает сетевые подсказки в обычный день без пар', () => {
    mockStore(false);
    render(<ScheduleComponent selectedDate={selectedDate} />);

    expect(screen.getByText('Сегодня нет пар')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
  });
});
