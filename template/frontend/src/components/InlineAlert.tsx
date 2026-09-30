import type { HTMLAttributes } from 'react';

type InlineAlertProps = HTMLAttributes<HTMLParagraphElement> & {
  tone?: 'error' | 'info';
};

export function InlineAlert({ tone = 'error', className = '', ...props }: InlineAlertProps) {
  const color = tone === 'error' ? 'text-red-700' : 'text-blue-700';
  return (
    <p
      {...props}
      role={tone === 'error' ? 'alert' : 'status'}
      className={`text-sm ${color} ${className}`.trim()}
    />
  );
}
