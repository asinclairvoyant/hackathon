import { useId, type InputHTMLAttributes } from 'react';
import { classes } from './classes';
import { FieldShell } from './Fields';

type FilePickerProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'children' | 'size'> & {
  label: string;
  hint?: string;
  error?: string;
};

export function FilePicker({ label, hint, error, id, className, 'aria-describedby': describedBy,
  ...props }: FilePickerProps) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  const description = [describedBy, error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : null]
    .filter(Boolean).join(' ') || undefined;

  return <FieldShell id={fieldId} label={label} hint={hint} error={error}>
    <input {...props} id={fieldId} type="file" aria-invalid={!!error || undefined}
      aria-describedby={description}
      className={classes('block w-full rounded-md border border-gray-300 bg-white p-2 text-sm text-gray-900 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:bg-gray-100', className)} />
  </FieldShell>;
}
