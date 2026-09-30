import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { classes } from './classes';
import { enabledIndex, edgeEnabledIndex } from './choices';

export type MenuItem = { id: string; label: string; onSelect: () => void; disabled?: boolean };

export function MenuButton({ label, items, emptyText = 'No actions', disabled = false }: {
  label: string; items: MenuItem[]; emptyText?: string; disabled?: boolean;
}) {
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  function openAt(edge: 'first' | 'last') {
    const index = edgeEnabledIndex(items, edge);
    setOpen(true);
    setActiveIndex(index);
    setTimeout(() => itemRefs.current[index]?.focus(), 0);
  }

  function close(restoreFocus = true) {
    setOpen(false);
    setActiveIndex(-1);
    if (restoreFocus) buttonRef.current?.focus();
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = enabledIndex(items, activeIndex, event.key === 'ArrowDown' ? 1 : -1);
      setActiveIndex(next);
      itemRefs.current[next]?.focus();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const next = edgeEnabledIndex(items, event.key === 'Home' ? 'first' : 'last');
      setActiveIndex(next);
      itemRefs.current[next]?.focus();
    }
  }

  return <div ref={rootRef} className="relative inline-block">
    <button ref={buttonRef} type="button" disabled={disabled} aria-haspopup="menu"
      aria-expanded={open} aria-controls={open ? menuId : undefined}
      onClick={() => open ? close() : openAt('first')}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openAt('first');
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          openAt('last');
        }
      }}
      className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50"
    >{label}</button>
    {open && <div id={menuId} role="menu" aria-label={label} onKeyDown={onMenuKeyDown}
      onBlur={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node | null)) close(false);
      }}
      className="absolute z-20 mt-1 min-w-full rounded-md border border-gray-200 bg-white p-1 shadow-lg">
      {items.map((item, index) => <button key={item.id} ref={(node) => { itemRefs.current[index] = node; }}
        type="button" role="menuitem" tabIndex={activeIndex === index ? 0 : -1}
        disabled={item.disabled} onFocus={() => setActiveIndex(index)}
        onClick={() => { if (!item.disabled) { item.onSelect(); close(); } }}
        className={classes('block w-full rounded px-3 py-2 text-left text-sm focus:bg-blue-100 focus:outline-none',
          item.disabled ? 'text-gray-400' : 'text-gray-900 hover:bg-gray-100')}
      >{item.label}</button>)}
      {!items.length && <p role="status" className="px-3 py-2 text-sm text-gray-600">{emptyText}</p>}
    </div>}
  </div>;
}
