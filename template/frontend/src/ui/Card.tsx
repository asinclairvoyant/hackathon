import type { HTMLAttributes, ReactNode } from 'react';
import { classes } from './classes';

type CardProps = HTMLAttributes<HTMLElement> & { title?: string; actions?: ReactNode };

export function Card({ title, actions, className, children, ...props }: CardProps) {
  return <section className={classes('rounded-lg border border-gray-200 bg-white p-5 shadow-sm', className)} {...props}>
    {(title || actions) && <header className="mb-4 flex items-center justify-between gap-3">
      {title && <h2 className="text-base font-semibold text-gray-900">{title}</h2>}
      {actions}
    </header>}
    {children}
  </section>;
}
