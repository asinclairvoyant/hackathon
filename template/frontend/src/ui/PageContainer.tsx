import type { HTMLAttributes } from 'react';
import { classes } from './classes';

export function PageContainer({ className, children, ...props }: HTMLAttributes<HTMLElement>) {
  return <main className={classes('mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8', className)} {...props}>
    {children}
  </main>;
}
