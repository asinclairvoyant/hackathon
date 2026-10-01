import type { HTMLAttributes, ReactNode } from 'react';
import { classes } from './classes';

type AlertProps = { children: ReactNode; tone?: 'info' | 'success' | 'warning' | 'error'; className?: string };

const tones = {
  info: 'border-blue-200 bg-blue-50 text-blue-900',
  success: 'border-green-200 bg-green-50 text-green-900',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  error: 'border-red-200 bg-red-50 text-red-900',
};

export function Alert({ children, tone = 'info', className }: AlertProps) {
  return <div role={tone === 'error' ? 'alert' : 'status'}
    className={classes('rounded-md border px-4 py-3 text-sm', tones[tone], className)}>{children}</div>;
}

type InlineAlertProps = HTMLAttributes<HTMLParagraphElement> & { tone?: 'error' | 'info' };

export function InlineAlert({ tone = 'error', className, ...props }: InlineAlertProps) {
  return <p {...props} role={tone === 'error' ? 'alert' : 'status'}
    className={classes('text-sm', tone === 'error' ? 'text-red-700' : 'text-blue-700', className)} />;
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return <span role="status" className="inline-flex items-center gap-2 text-sm text-gray-600">
    <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
    {label}
  </span>;
}

export function EmptyState({ title, description, action }: {
  title: string; description?: string; action?: ReactNode;
}) {
  return <div className="rounded-lg border border-dashed border-gray-300 px-6 py-10 text-center">
    <h2 className="font-semibold text-gray-900">{title}</h2>
    {description && <p className="mt-2 text-sm text-gray-600">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>;
}
