// Template-only tests: verify reusable form, list, and action-display state.
// These tests do not implement or validate requirements of any specific task.
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { expect, test, vi } from 'vitest';
import { FormFailure, useFormState } from '../src/hooks/useFormState';
import { useListResource, useUrlListState } from '../src/hooks/useUrlListState';
import { ActionGuard, canPerform } from '../src/permissions/actions';

test('form state accumulates validation errors, submits once, and tracks unsaved changes', async () => {
  const save = vi.fn(async () => undefined);
  const { result } = renderHook(() => useFormState({ first: '', second: '' }, {
    validate: (values) => ({
      ...(values.first ? {} : { first: 'First required' }),
      ...(values.second ? {} : { second: 'Second required' }),
    }),
    submit: save,
  }));
  await act(async () => { expect(await result.current.submit()).toBe(false); });
  expect(result.current.errors).toEqual({ first: 'First required', second: 'Second required' });
  act(() => { result.current.setField('first', 'A'); result.current.setField('second', 'B'); });
  expect(result.current.dirty).toBe(true);
  await act(async () => { expect(await result.current.submit()).toBe(true); });
  expect(save).toHaveBeenCalledOnce();
  expect(result.current.dirty).toBe(false);
  act(() => result.current.setField('first', 'Changed'));
  act(() => result.current.reset());
  expect(result.current.values.first).toBe('A');
  expect(result.current.dirty).toBe(false);
});

test('form state accepts field errors from an unsuccessful server submission', async () => {
  const { result } = renderHook(() => useFormState({ text: 'value' }, {
    submit: async () => { throw new FormFailure('Cannot save', { text: 'Text rejected' }); },
  }));
  await act(async () => { expect(await result.current.submit()).toBe(false); });
  expect(result.current.errors.text).toBe('Text rejected');
  expect(result.current.formError).toBe('Cannot save');
});

function ListProbe() {
  const { state, update, reset } = useUrlListState({ query: '', page: '1', order: 'recent' });
  const location = useLocation();
  return <div>
    <output>{location.search}</output>
    <span>{state.query} {state.page} {state.order}</span>
    <button onClick={() => update({ query: 'new' }, { reset: ['page'] })}>Filter</button>
    <button onClick={() => reset()}>Reset</button>
  </div>;
}

test('list URL state changes only declared parameters and resets the page', () => {
  render(<MemoryRouter initialEntries={['/?query=old&page=5&other=keep']}><ListProbe /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
  expect(screen.getByText('?query=new&other=keep')).toBeInTheDocument();
  expect(screen.getByText('new 1 recent')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
  expect(screen.getByText('?other=keep')).toBeInTheDocument();
});

test('list resource aborts stale requests when query changes', async () => {
  const signals: AbortSignal[] = [];
  const load = vi.fn((_query: { query: string }, signal: AbortSignal) => {
    signals.push(signal);
    return new Promise<string>(() => {});
  });
  const { rerender } = renderHook(({ query }) => useListResource({ query }, load), {
    initialProps: { query: 'first' },
  });
  rerender({ query: 'second' });
  await waitFor(() => expect(signals).toHaveLength(2));
  expect(signals[0].aborted).toBe(true);
  expect(signals[1].aborted).toBe(false);
});

test('action results only show explicitly allowed controls', () => {
  expect(canPerform({ inspect: true, change: false }, 'missing')).toBe(false);
  render(<ActionGuard actions={{ inspect: true, change: false }} action="change"
    fallback={<span>Unavailable</span>}><button>Do action</button></ActionGuard>);
  expect(screen.getByText('Unavailable')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Do action' })).not.toBeInTheDocument();
});
