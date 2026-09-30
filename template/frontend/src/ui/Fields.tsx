import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { classes } from './classes';

type FieldInfo = { label: string; hint?: string; error?: string };

type ShellProps = FieldInfo & { id: string; children: ReactNode };

export function FieldShell({ id, label, hint, error, children }: ShellProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-gray-800">{label}</label>
      {children}
      {hint && !error && <p id={`${id}-hint`} className="text-sm text-gray-600">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-sm text-red-700" role="alert">{error}</p>}
    </div>
  );
}

const controlClass = 'block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-700 focus:outline-2 focus:outline-blue-700 disabled:bg-gray-100';

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & FieldInfo;

export function TextField({ label, hint, error, id, className, ...props }: TextFieldProps) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error}>
      <input id={fieldId} aria-invalid={!!error || undefined}
        aria-describedby={error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined}
        className={classes(controlClass, className)} {...props} />
    </FieldShell>
  );
}

type TextAreaFieldProps = TextareaHTMLAttributes<HTMLTextAreaElement> & FieldInfo;

export function TextAreaField({ label, hint, error, id, className, ...props }: TextAreaFieldProps) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error}>
      <textarea id={fieldId} aria-invalid={!!error || undefined}
        aria-describedby={error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined}
        className={classes(controlClass, className)} {...props} />
    </FieldShell>
  );
}

type SelectFieldProps = SelectHTMLAttributes<HTMLSelectElement> & FieldInfo;

export function SelectField({ label, hint, error, id, className, children, ...props }: SelectFieldProps) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error}>
      <select id={fieldId} aria-invalid={!!error || undefined}
        aria-describedby={error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined}
        className={classes(controlClass, className)} {...props}>{children}</select>
    </FieldShell>
  );
}

type CheckboxFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & FieldInfo;

export function CheckboxField({ label, hint, error, id, className, ...props }: CheckboxFieldProps) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  return (
    <div className="space-y-1">
      <label htmlFor={fieldId} className="inline-flex items-start gap-2 text-sm text-gray-800">
        <input id={fieldId} type="checkbox" aria-invalid={!!error || undefined}
          aria-describedby={error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined}
          className={classes('mt-0.5 h-4 w-4 rounded border-gray-300', className)} {...props} />
        <span>{label}</span>
      </label>
      {hint && !error && <p id={`${fieldId}-hint`} className="text-sm text-gray-600">{hint}</p>}
      {error && <p id={`${fieldId}-error`} className="text-sm text-red-700" role="alert">{error}</p>}
    </div>
  );
}
