import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { HeaderComponent } from '../../components/HeaderComponent';
import { useStore } from '../../hooks/useStore';
import { ModalProvider } from '../../providers/ModalProvider';

function openUpdatesSection() {
  render(
    <MemoryRouter>
      <ModalProvider>
        <HeaderComponent title="КАИСТ" />
      </ModalProvider>
    </MemoryRouter>
  );

  const title = screen.getByRole('heading', { name: 'КАИСТ' });
  for (let i = 0; i < 5; i += 1) fireEvent.click(title);

  expect(screen.getByRole('button', { name: 'Скопировать ID устройства' })).toBeInTheDocument();
  const section = screen.getByRole('heading', { name: 'Обновлено · МСК' }).closest('section');
  if (!section) throw new Error('В модалке не найден раздел дат обновления');
  return within(section);
}

describe('DebugModal: даты обновления', () => {
  it('показывает для каждого файла дату и точное время по Москве', () => {
    useStore.setState({
      scheduleUpdatedAt: '2026-12-09T22:04:32.077Z',
      examsUpdatedAt: '2026-12-09T12:06:07+06:00',
      studentsUpdatedAt: '2026-12-09T21:00:00Z',
    });

    const updates = openUpdatesSection();
    expect(updates.getByText('Расписание').parentElement).toHaveTextContent('10.12.2026, 01:04:32');
    expect(updates.getByText('Экзамены').parentElement).toHaveTextContent('09.12.2026, 09:06:07');
    expect(updates.getByText('Студенты').parentElement).toHaveTextContent('10.12.2026, 00:00:00');
  });

  it('показывает прочерк вместо отсутствующей или некорректной даты', () => {
    useStore.setState({
      scheduleUpdatedAt: null,
      examsUpdatedAt: 'не дата',
      studentsUpdatedAt: '',
    });

    const updates = openUpdatesSection();
    expect(updates.getAllByText('—')).toHaveLength(3);
  });
});
