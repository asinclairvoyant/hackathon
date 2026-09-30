import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

export type FieldErrors<T> = Partial<Record<Extract<keyof T, string>, string>>;
export type FormStatus = 'idle' | 'submitting' | 'success' | 'error';

export class FormFailure<T> extends Error {
  constructor(message: string, public fieldErrors: FieldErrors<T> = {}) {
    super(message);
    this.name = 'FormFailure';
  }
}

type FormOptions<T> = {
  validate?: (values: T) => FieldErrors<T>;
  submit: (values: T, signal: AbortSignal) => Promise<unknown>;
};

export function useFormState<T extends Record<string, unknown>>(initialValues: T, options: FormOptions<T>) {
  const baseline = useRef(initialValues);
  const submitRef = useRef(options.submit);
  const validateRef = useRef(options.validate);
  submitRef.current = options.submit;
  validateRef.current = options.validate;

  const [values, setValues] = useState<T>(initialValues);
  const [errors, setErrors] = useState<FieldErrors<T>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [status, setStatus] = useState<FormStatus>('idle');
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => () => inFlight.current?.abort(), []);

  const setField = useCallback(<K extends keyof T>(field: K, value: T[K]) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setFormError(null);
    setStatus((current) => current === 'submitting' ? current : 'idle');
  }, []);

  const reset = useCallback((nextValues?: T) => {
    inFlight.current?.abort();
    inFlight.current = null;
    const next = nextValues ?? baseline.current;
    baseline.current = next;
    setValues(next);
    setErrors({});
    setFormError(null);
    setStatus('idle');
  }, []);

  const submit = useCallback(async (event?: FormEvent) => {
    event?.preventDefault();
    if (inFlight.current) return false;
    setFormError(null);
    const fieldErrors = validateRef.current?.(values) ?? {};
    if (Object.keys(fieldErrors).length) {
      setErrors(fieldErrors);
      setStatus('error');
      return false;
    }

    const controller = new AbortController();
    inFlight.current = controller;
    setErrors({});
    setFormError(null);
    setStatus('submitting');
    try {
      await submitRef.current(values, controller.signal);
      if (controller.signal.aborted) return false;
      baseline.current = values;
      setStatus('success');
      return true;
    } catch (error) {
      if (controller.signal.aborted) return false;
      if (error instanceof FormFailure) {
        setErrors(error.fieldErrors as FieldErrors<T>);
      }
      setFormError(error instanceof Error ? error.message : String(error));
      setStatus('error');
      return false;
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
    }
  }, [values]);

  const dirty = (Object.keys(values) as Array<keyof T>)
    .some((field) => !Object.is(values[field], baseline.current[field]));

  return { values, setField, setValues, errors, setErrors, formError, status,
    submitting: status === 'submitting', dirty, submit, reset };
}
