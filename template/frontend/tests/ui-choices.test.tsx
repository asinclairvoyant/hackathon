// Template-only tests: verify generic choice controls and keyboard/focus behavior.
// These tests do not implement or validate requirements of any specific task.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { Combobox } from '../src/ui/Combobox';
import { MenuButton } from '../src/ui/MenuButton';
import { MultiSelect } from '../src/ui/MultiSelect';

const options = [
  { id: 'one', label: 'Alpha' },
  { id: 'two', label: 'Beta' },
  { id: 'three', label: 'Gamma', disabled: true },
];

describe('task-neutral choice controls', () => {
  test('combobox filters, selects with keyboard, and restores the selected value on Escape', () => {
    const onSelect = vi.fn();
    const view = render(<Combobox label="Pick an item" options={options} selectedId={null}
      onSelect={onSelect} emptyText="Nothing found" />);
    const input = screen.getByRole('combobox', { name: 'Pick an item' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'be' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(options[1]);
    expect(input).toHaveAttribute('aria-expanded', 'false');

    view.rerender(<Combobox label="Pick an item" options={options} selectedId="two"
      onSelect={onSelect} emptyText="Nothing found" />);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'zzz' } });
    expect(screen.getByText('Nothing found')).toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(input).toHaveValue('Beta');
  });

  test('menu supports arrow navigation, action selection, and Escape focus return', async () => {
    const first = vi.fn();
    const second = vi.fn();
    render(<MenuButton label="More options" items={[
      { id: 'a', label: 'First action', onSelect: first },
      { id: 'b', label: 'Second action', onSelect: second },
    ]} />);
    const trigger = screen.getByRole('button', { name: 'More options' });
    fireEvent.click(trigger);
    const firstItem = screen.getByRole('menuitem', { name: 'First action' });
    await waitFor(() => expect(firstItem).toHaveFocus());
    fireEvent.keyDown(firstItem, { key: 'ArrowDown' });
    const secondItem = screen.getByRole('menuitem', { name: 'Second action' });
    expect(secondItem).toHaveFocus();
    fireEvent.click(secondItem);
    expect(second).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  test('multiselect toggles via keyboard and retains multiple selected items', async () => {
    const onChange = vi.fn();
    const view = render(<MultiSelect label="Choose values" options={options} selectedIds={['one']}
      onChange={onChange} />);
    const trigger = screen.getByRole('button', { name: /Choose values/ });
    fireEvent.click(trigger);
    const search = screen.getByRole('searchbox', { name: 'Search options' });
    await waitFor(() => expect(search).toHaveFocus());
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    fireEvent.keyDown(screen.getByRole('option', { name: 'Alpha' }), { key: 'ArrowDown' });
    const second = screen.getByRole('option', { name: 'Beta' });
    expect(second).toHaveFocus();
    fireEvent.keyDown(second, { key: ' ' });
    expect(onChange).toHaveBeenCalledWith(['one', 'two']);

    view.rerender(<MultiSelect label="Choose values" options={options} selectedIds={['one', 'two']}
      onChange={onChange} />);
    expect(screen.getByRole('option', { name: 'Beta' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(screen.getByRole('option', { name: 'Beta' }), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
