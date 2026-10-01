import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import { ActionMenu, AppDialog, EmptyState, FilePicker, LoadingState, SectionTabs, ToastRegion } from '../src/components';
import { getApiErrorMessage } from '../src/api/errors';
import { useKeyboardShortcut } from '../src/hooks/useKeyboardShortcut';

describe('neutral scaffold components', () => {
  it('renders a labelled dialog and tab group', () => {
    render(<AppDialog open onOpenChange={vi.fn()} title="Details">Body</AppDialog>);
    expect(screen.getByRole('dialog', { name: 'Details' })).toBeInTheDocument();
    render(<SectionTabs tabs={[{ value: 'first', label: 'First', content: 'First content' }]} />);
    expect(screen.getByRole('tab', { name: 'First' })).toBeInTheDocument();
  });

  it('renders neutral input, status, empty and toast content', () => {
    render(<FilePicker label="Choose file" hint="Any file" />);
    render(<LoadingState />);
    render(<EmptyState title="Nothing here" />);
    render(<ToastRegion messages={[{ id: 'one', title: 'Saved' }]} onDismiss={vi.fn()} />);
    render(<ActionMenu label="Actions" items={[{ label: 'Open', onSelect: vi.fn() }]} />);
    expect(screen.getByLabelText('Choose file')).toHaveAttribute('type', 'file');
    expect(screen.getByText('Loading…')).toHaveAttribute('role', 'status');
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Actions' })).toBeInTheDocument();
  });

  it('does not intercept typing in inputs by default', () => {
    const handler = vi.fn();
    renderHook(() => useKeyboardShortcut({ key: 'k' }, handler));
    const input = document.createElement('input');
    document.body.append(input);
    fireEvent.keyDown(input, { key: 'k' });
    expect(handler).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'k' });
    expect(handler).toHaveBeenCalledOnce();
    input.remove();
  });

  it('keeps unknown errors generic', () => {
    expect(getApiErrorMessage(new Error('internal stack'))).toBe('Something went wrong. Please try again.');
  });
});
