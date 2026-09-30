import { useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAsyncResource } from './useAsyncResource';

type QueryState = Record<string, string>;

export function useUrlListState<T extends QueryState>(initial: T) {
  const defaults = useRef(initial);
  const [params, setParams] = useSearchParams();
  const state = { ...defaults.current } as T;
  for (const key of Object.keys(defaults.current)) {
    state[key as keyof T] = (params.get(key) ?? defaults.current[key]) as T[keyof T];
  }

  const update = useCallback((patch: Partial<T>, options: {
    replace?: boolean; reset?: Array<keyof T>;
  } = {}) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      for (const key of options.reset ?? []) {
        next.delete(String(key));
      }
      for (const [key, value] of Object.entries(patch)) {
        if (value == null || value === defaults.current[key]) next.delete(key);
        else next.set(key, String(value));
      }
      return next;
    }, { replace: options.replace ?? true });
  }, [setParams]);

  const reset = useCallback((options: { replace?: boolean } = {}) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      for (const key of Object.keys(defaults.current)) next.delete(key);
      return next;
    }, { replace: options.replace ?? true });
  }, [setParams]);

  return { state, update, reset };
}

export function useListResource<T, Q extends QueryState>(
  query: Q,
  load: (query: Q, signal: AbortSignal) => Promise<T>,
) {
  const key = JSON.stringify(query);
  const queryRef = useRef(query);
  const loadRef = useRef(load);
  queryRef.current = query;
  loadRef.current = load;
  return useAsyncResource((signal) => loadRef.current(queryRef.current, signal), key);
}
