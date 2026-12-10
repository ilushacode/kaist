import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { ModalProvider, RoutedModalProvider, useModal } from '../ModalProvider';

function Trigger() {
  const { openModal } = useModal();
  return <button onClick={() => openModal(() => <><h2>Проверка окна</h2><button>Действие</button></>)}>
    Открыть окно
  </button>;
}

afterEach(() => vi.restoreAllMocks());

it('переводит фокус в подписанный диалог, удерживает Tab и возвращает фокус после Escape', () => {
  // jsdom не рассчитывает размеры видимых кнопок.
  const rect = new DOMRect(0, 0, 10, 10);
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue(
    Object.assign([rect], { item: (i: number) => i === 0 ? rect : null }) as unknown as DOMRectList
  );
  render(<ModalProvider><Trigger/><button>Фоновая команда</button></ModalProvider>);
  const trigger = screen.getByRole('button', { name: 'Открыть окно' });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'Проверка окна' });
  const close = within(dialog).getByRole('button', { name: 'Закрыть окно' });
  const action = within(dialog).getByRole('button', { name: 'Действие' });
  expect(dialog).toHaveAttribute('aria-modal', 'true');
  expect(screen.getByText('Фоновая команда').closest('[inert]')).not.toBeNull();
  expect(close).toHaveFocus();
  fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
  expect(action).toHaveFocus();
  fireEvent.keyDown(action, { key: 'Tab' });
  expect(close).toHaveFocus();
  fireEvent.keyDown(close, { key: 'Escape' });
  expect(trigger).toHaveFocus();
  expect(screen.getByText('Фоновая команда').closest('[inert]')).toBeNull();
});

it('закрывает диалог нажатием на полоску без отдельного крестика', () => {
  render(<ModalProvider><Trigger/></ModalProvider>);
  const trigger = screen.getByRole('button', { name: 'Открыть окно' });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog');
  const close = within(dialog).getByRole('button', { name: 'Закрыть окно' });
  expect(close).toHaveClass('modal-sheet__drag-handle');
  expect(close.querySelector('svg')).toBeNull();
  fireEvent.click(close);
  expect(trigger).toHaveFocus();
  expect(trigger.closest('[inert]')).toBeNull();
});

it('закрывает окно по Escape, если после удаления поля фокус оказался на body', () => {
  render(<ModalProvider><Trigger/></ModalProvider>);
  const trigger = screen.getByRole('button', { name: 'Открыть окно' });
  trigger.focus();
  fireEvent.click(trigger);
  const close = screen.getByRole('button', { name: 'Закрыть окно' });
  close.blur();
  expect(document.body).toHaveFocus();
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(trigger).toHaveFocus();
  expect(trigger.closest('[inert]')).toBeNull();
});

it('закрывает прежний диалог при переходе назад, снимает inert с новой страницы', () => {
  function Back() {
    const navigate = useNavigate();
    return <button onClick={() => navigate(-1)}>История назад</button>;
  }
  render(<MemoryRouter initialEntries={['/', '/teachers']} initialIndex={1}>
    <RoutedModalProvider><Back/><Routes>
      <Route path="/" element={<h2>Расписание</h2>} />
      <Route path="/teachers" element={<Trigger/>} />
    </Routes></RoutedModalProvider>
  </MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Открыть окно' }));
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  fireEvent.click(screen.getByText('История назад'));
  expect(screen.getByRole('heading', { name: 'Расписание' }).closest('[inert]')).toBeNull();
  const exit = screen.queryByText('Проверка окна');
  if (exit) expect(exit.closest('[inert]')).not.toBeNull();
});
