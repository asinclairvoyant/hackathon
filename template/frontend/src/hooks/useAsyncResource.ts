import { useCallback, useEffect, useRef, useState } from 'react';

type AsyncState<T> = {
  data: T | null;
  loading: boolean;
  error: Error | null;
};

export function useAsyncResource<T>(load: (signal: AbortSignal) => Promise<T>, key: string | number = '') {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<AsyncState<T>>({ data: null, loading: true, error: null });
  const loadRef = useRef(load);
  loadRef.current = load;
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    loadRef.current(controller.signal).then(
      (data) => { if (!controller.signal.aborted) setState({ data, loading: false, error: null }); },
      (reason) => {
        if (!controller.signal.aborted) {
          setState((current) => ({ ...current, loading: false,
            error: reason instanceof Error ? reason : new Error(String(reason)) }));
        }
      },
    );
    return () => controller.abort();
  }, [key, revision]);

  return { ...state, refresh };
}
