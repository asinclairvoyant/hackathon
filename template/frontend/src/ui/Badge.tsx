import type { ReactNode } from 'react';
import { classes } from './classes';

type BadgeProps = { children: ReactNode; tone?: 'neutral' | 'info' | 'success' | 'warning' | 'error' };

const tones = {
  neutral: 'bg-gray-100 text-gray-800',
  info: 'bg-blue-100 text-blue-900',
  success: 'bg-green-100 text-green-900',
  warning: 'bg-amber-100 text-amber-900',
  error: 'bg-red-100 text-red-900',
};

export function Badge({ children, tone = 'neutral' }: BadgeProps) {
  return <span className={classes('inline-flex rounded-full px-2 py-0.5 text-xs font-medium', tones[tone])}>
    {children}
  </span>;
}
