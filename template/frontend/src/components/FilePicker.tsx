import { useId, type InputHTMLAttributes } from 'react';

type FilePickerProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'children'> & {
  label: string;
  hint?: string;
};

export function FilePicker({ label, hint, id, className = '', ...props }: FilePickerProps) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const hintId = `${inputId}-hint`;
  const describedBy = [props['aria-describedby'], hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={inputId} className="mb-1 block text-sm font-medium text-gray-700">{label}</label>
      <input
        {...props}
        id={inputId}
        type="file"
        aria-describedby={describedBy}
        className={`block w-full rounded border border-gray-300 p-2 text-sm ${className}`.trim()}
      />
      {hint && <p id={hintId} className="mt-1 text-sm text-gray-600">{hint}</p>}
    </div>
  );
}
