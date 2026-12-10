import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ScheduleLesson } from '../ScheduleLesson';
import { useStore } from '../../../hooks/useStore';
import { mapLesson } from '../../../utils/schedule';

const { openModal } = vi.hoisted(() => ({ openModal: vi.fn() }));
vi.mock('../../../providers/ModalProvider', () => ({ useModal: () => ({ openModal }) }));
afterEach(async () => { cleanup(); openModal.mockClear(); vi.restoreAllMocks(); await useStore.getState().resetAll(); });

it('короткий клик раскрывает скрытую пару без модального окна', () => {
  const lesson = mapLesson({ s: 'Математика', k: 'лек', t: '09:00' });
  useStore.getState().setSingleGroup('3439');
  useStore.getState().toggleLessonHidden('3439', lesson.seriesKey!, true);
  render(<ScheduleLesson lessons={[lesson]} date={new Date(2026, 10, 12)} />);
  const card = screen.getByRole('button');
  expect(card.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(card);
  expect(card.getAttribute('aria-expanded')).toBe('true');
  expect(openModal).not.toHaveBeenCalled();
  fireEvent.click(card);
  expect(openModal).toHaveBeenCalledTimes(1);
});

it('показывает предупреждение и не скрывает пару при переполнении хранилища', () => {
  const lesson = mapLesson({ s: 'Математика', k: 'лек', t: '09:00' });
  useStore.getState().setSingleGroup('3439А');
  render(<ScheduleLesson lessons={[lesson]} date={new Date(2026, 10, 12)} />);
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
  const card = screen.getByRole('button');
  fireEvent.keyDown(card, { key: 'h' });
  expect(card).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('alert')).toHaveTextContent('Не удалось сохранить видимость пары');
  write.mockRestore();
  fireEvent.keyDown(card, { key: 'h' });
  expect(card).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('alert')).toBeNull();
});
