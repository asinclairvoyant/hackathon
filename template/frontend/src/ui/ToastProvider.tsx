import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { classes } from './classes';

type Tone = 'info' | 'success' | 'warning' | 'error';
type Toast = { id: number; message: string; tone: Tone };
type ToastContextValue = { notify: (message: string, tone?: Tone) => void };

const ToastContext = createContext<ToastContextValue | null>(null);
const toneClasses = {
  info: 'border-blue-200 bg-blue-50 text-blue-900',
  success: 'border-green-200 bg-green-50 text-green-900',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  error: 'border-red-200 bg-red-50 text-red-900',
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback((message: string, tone: Tone = 'info') => {
    const id = nextId.current++;
    setToasts((current) => [...current, { id, message, tone }]);
    timers.current.set(id, setTimeout(() => dismiss(id), 5000));
  }, [dismiss]);

  useEffect(() => {
    const activeTimers = timers.current;
    return () => {
      for (const timer of activeTimers.values()) clearTimeout(timer);
      activeTimers.clear();
    };
  }, []);

  return <ToastContext.Provider value={{ notify }}>
    {children}
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2" aria-live="polite">
      {toasts.map((toast) => <div key={toast.id} role={toast.tone === 'error' ? 'alert' : 'status'}
        className={classes('pointer-events-auto flex items-start gap-3 rounded-md border px-4 py-3 text-sm shadow-md', toneClasses[toast.tone])}>
        <span className="flex-1">{toast.message}</span>
        <button type="button" onClick={() => dismiss(toast.id)} aria-label="Dismiss notification"
          className="rounded px-1 hover:bg-black/10 focus-visible:outline-2">×</button>
      </div>)}
    </div>
  </ToastContext.Provider>;
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within ToastProvider');
  return context;
}
