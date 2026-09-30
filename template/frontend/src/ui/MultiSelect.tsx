import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { classes } from './classes';
import { enabledIndex, edgeEnabledIndex, type Choice } from './choices';

type MultiSelectProps = {
  label: string;
  options: Choice[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  searchLabel?: string;
  emptyText?: string;
  selectedSummary?: (count: number) => string;
  disabled?: boolean;
};

export function MultiSelect({ label, options, selectedIds, onChange,
  searchLabel = 'Search options', emptyText = 'No results',
  selectedSummary = (count) => `${count} selected`, disabled = false }: MultiSelectProps) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const visible = useMemo(() => options.filter((option) =>
    option.label.toLocaleLowerCase().includes(query.toLocaleLowerCase())), [options, query]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery('');
        setActiveIndex(-1);
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  function close(restoreFocus = true) {
    setOpen(false);
    setQuery('');
    setActiveIndex(-1);
    if (restoreFocus) buttonRef.current?.focus();
  }

  function toggle(id: string) {
    const next = selectedIds.includes(id)
      ? selectedIds.filter((selected) => selected !== id)
      : [...selectedIds, id];
    onChange(next);
  }

  function focusItem(index: number) {
    setActiveIndex(index);
    itemRefs.current[index]?.focus();
  }

  function onOptionKeyDown(event: KeyboardEvent<HTMLDivElement>, index: number) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      focusItem(enabledIndex(visible, index, event.key === 'ArrowDown' ? 1 : -1));
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      focusItem(edgeEnabledIndex(visible, event.key === 'Home' ? 'first' : 'last'));
    } else if ((event.key === ' ' || event.key === 'Enter') && !visible[index].disabled) {
      event.preventDefault();
      toggle(visible[index].id);
    }
  }

  return <div ref={rootRef} className="relative inline-block min-w-48">
    <button ref={buttonRef} type="button" disabled={disabled} aria-haspopup="listbox"
      aria-expanded={open} aria-controls={open ? listId : undefined}
      onClick={() => {
        if (open) close();
        else { setOpen(true); setTimeout(() => searchRef.current?.focus(), 0); }
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' && !open) {
          event.preventDefault();
          setOpen(true);
          setTimeout(() => searchRef.current?.focus(), 0);
        }
      }}
      className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50"
    >{label}{selectedIds.length ? ` · ${selectedSummary(selectedIds.length)}` : ''}</button>
    {open && <div className="absolute z-20 mt-1 w-full min-w-64 rounded-md border border-gray-200 bg-white p-2 shadow-lg"
      onBlur={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node | null)) close(false);
      }}>
      <label className="block text-xs font-medium text-gray-700">
        {searchLabel}
        <input ref={searchRef} type="search" value={query}
          onChange={(event) => { setQuery(event.target.value); setActiveIndex(-1); }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { event.preventDefault(); close(); }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              focusItem(edgeEnabledIndex(visible, event.key === 'ArrowDown' ? 'first' : 'last'));
            }
          }}
          className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-blue-700" />
      </label>
      <div id={listId} role="listbox" aria-label={label} aria-multiselectable="true"
        className="mt-2 max-h-60 overflow-y-auto">
        {visible.map((option, index) => <div key={option.id} ref={(node) => { itemRefs.current[index] = node; }}
          role="option" tabIndex={activeIndex === index ? 0 : -1}
          aria-selected={selectedIds.includes(option.id)} aria-disabled={option.disabled || undefined}
          onFocus={() => setActiveIndex(index)}
          onClick={() => { if (!option.disabled) toggle(option.id); }}
          onKeyDown={(event) => onOptionKeyDown(event, index)}
          className={classes('flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm focus:bg-blue-100 focus:outline-none',
            option.disabled ? 'cursor-not-allowed text-gray-400' : 'text-gray-900 hover:bg-gray-100')}
        >
          <span aria-hidden="true" className="w-4">{selectedIds.includes(option.id) ? '✓' : ''}</span>
          {option.label}
        </div>)}
      </div>
      {!visible.length && <p role="status" className="px-2 py-2 text-sm text-gray-600">{emptyText}</p>}
    </div>}
  </div>;
}
