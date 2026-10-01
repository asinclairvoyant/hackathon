import { useEffect, useRef } from 'react';

type Shortcut = {
  key: string;
  ctrl?: boolean;
  meta?: boolean;
  alt?: boolean;
  shift?: boolean;
  allowInInput?: boolean;
};

/** Optional page-level shortcut; ignores editable controls unless explicitly allowed. */
export function useKeyboardShortcut(shortcut: Shortcut, handler: (event: KeyboardEvent) => void) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  const { key, ctrl = false, meta = false, alt = false, shift = false, allowInInput = false } = shortcut;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== key.toLowerCase() || event.ctrlKey !== ctrl ||
          event.metaKey !== meta || event.altKey !== alt || event.shiftKey !== shift) return;
      const target = event.target;
      if (!allowInInput && target instanceof HTMLElement &&
          (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      handlerRef.current(event);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [key, ctrl, meta, alt, shift, allowInInput]);
}
