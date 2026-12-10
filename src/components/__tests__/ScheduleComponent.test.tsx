import { ModalProvider } from '../../providers/ModalProvider';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ScheduleComponent } from '../ScheduleComponent';
import { useStore } from '../../hooks/useStore';

vi.mock('../../hooks/useStore', () => ({ useStore: vi.fn() }));

const selectedDate = new Date(2026, 11, 9);
const retryBootstrap = vi.fn();

function mockStore(scheduleError: boolean, scheduleGroups: Record<string, []> = {}) {
  const state = {
    selectedGroup: '3439',
    groups: ['3439'],
    scheduleGroups,
    scheduleLoading: false,
    scheduleError,
    retryBootstrap,
  };
  vi.mocked(useStore).mockImplementation((selector) => selector?.(state as never));
}

describe('ScheduleComponent', () => {
  it('отделяет ошибку загрузки от дня без пар и позволяет повторить запрос', () => {
    mockStore(true);
    render(<ModalProvider><ScheduleComponent selectedDate={selectedDate} /></ModalProvider>);

    expect(screen.getByText('Расписание не загрузилось')).toBeInTheDocument();
    expect(screen.queryByText('Сегодня нет пар')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(retryBootstrap).toHaveBeenCalledTimes(1);
  });

  it('показывает, что выбранная группа отсутствует, и открывает выбор другой группы', () => {
    mockStore(false, { '4191': [] });
    render(<ModalProvider><ScheduleComponent selectedDate={selectedDate} /></ModalProvider>);
    expect(screen.getByText('Для группы 3439 нет расписания в загруженных данных')).toBeInTheDocument();
    expect(screen.queryByText('Сегодня нет пар')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Выбрать группу' }));
    expect(screen.getByRole('dialog', { name: 'Добавить в избранное' })).toBeInTheDocument();
  });

  it('не показывает сетевые подсказки в обычный день без пар', () => {
    mockStore(false);
    render(<ModalProvider><ScheduleComponent selectedDate={selectedDate} /></ModalProvider>);

    expect(screen.getByText('Сегодня нет пар')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
  });
});
