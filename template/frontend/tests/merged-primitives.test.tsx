// Template-only tests for optional, application-neutral primitives.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { Dialog, FilePicker, InlineAlert } from '../src/ui';
import { useKeyboardShortcut } from '../src/hooks/useKeyboardShortcut';

test('file picker exposes its label, hint and error without losing native file props', () => {
  render(<FilePicker label="Choose a file" hint="CSV or JSON" error="Select a file" accept=".csv,.json" />);
  const input = screen.getByLabelText('Choose a file');
  expect(input).toHaveAttribute('type', 'file');
  expect(input).toHaveAttribute('accept', '.csv,.json');
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(input).toHaveAccessibleDescription('Select a file');
});

test('inline alerts keep the shared semantic feedback roles', () => {
  render(<><InlineAlert>Invalid value</InlineAlert><InlineAlert tone="info">Available</InlineAlert></>);
  expect(screen.getByRole('alert')).toHaveTextContent('Invalid value');
  expect(screen.getByRole('status')).toHaveTextContent('Available');
});

test('dialog preserves its existing controlled API with accessible close behavior', () => {
  const onClose = vi.fn();
  render(<Dialog open title="Settings" onClose={onClose}>Preferences</Dialog>);
  expect(screen.getByRole('dialog', { name: 'Settings' })).toHaveTextContent('Preferences');
  fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
  expect(onClose).toHaveBeenCalledOnce();
});

function ShortcutProbe({ onShortcut }: { onShortcut: () => void }) {
  useKeyboardShortcut({ key: 'k', ctrl: true }, onShortcut);
  return <input aria-label="Editable" />;
}

test('keyboard shortcut ignores editable controls unless explicitly enabled', () => {
  const onShortcut = vi.fn();
  render(<ShortcutProbe onShortcut={onShortcut} />);
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  const input = screen.getByRole('textbox', { name: 'Editable' });
  fireEvent.keyDown(input, { key: 'k', ctrlKey: true });
  expect(onShortcut).toHaveBeenCalledOnce();
});
