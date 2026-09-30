import type { ReactNode } from 'react';

export type AllowedActions = Readonly<Record<string, boolean>>;

export function canPerform(actions: AllowedActions | null | undefined, action: string): boolean {
  return actions?.[action] === true;
}

export function ActionGuard({ actions, action, children, fallback = null }: {
  actions: AllowedActions | null | undefined;
  action: string;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  return canPerform(actions, action) ? <>{children}</> : <>{fallback}</>;
}
