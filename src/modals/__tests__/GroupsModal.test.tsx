import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useStore } from '../../hooks/useStore';
import { ModalProvider, useModal } from '../../providers/ModalProvider';
import GroupsModal from '../GroupsModal';

function Trigger() {
  const { openModal } = useModal();
  return <button onClick={() => openModal(GroupsModal)}>Список групп</button>;
}

it('сохраняет суффикс в поле, выбирает точную группу и не вкладывает удаление в кнопку выбора', () => {
  useStore.setState({
    groups: ['3439', '3439-Б'],
    selectedGroup: '3439',
    scheduleGroups: { '3439': [], '3439-Б': [] },
  });
  render(<ModalProvider><Trigger /></ModalProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Список групп' }));
  const dialog = screen.getByRole('dialog');
  const input = within(dialog).getByRole('textbox', { name: 'Номер группы' });
  fireEvent.change(input, { target: { value: '3439-Б' } });
  expect(input).toHaveValue('3439-Б');
  expect(within(dialog).queryByRole('button', { name: '3439' })).toBeNull();
  const select = within(dialog).getByRole('button', { name: '3439-Б' });
  const remove = within(dialog).getByRole('button', { name: 'Удалить группу 3439-Б' });
  expect(select.contains(remove)).toBe(false);
  fireEvent.click(select);
  expect(useStore.getState().selectedGroup).toBe('3439-Б');
});
