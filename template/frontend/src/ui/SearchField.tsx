import { useId, type InputHTMLAttributes } from 'react';
import { classes } from './classes';

type SearchFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: string };

export function SearchField({ label, id, className, ...props }: SearchFieldProps) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  return <div className="space-y-1">
    <label htmlFor={fieldId} className="block text-sm font-medium text-gray-800">{label}</label>
    <input id={fieldId} type="search" className={classes(
      'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-2 focus:outline-blue-700',
      className,
    )} {...props} />
  </div>;
}
