import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { classes } from './classes';
import { enabledIndex, edgeEnabledIndex, type Choice } from './choices';

type ComboboxProps = {
  label: string;
  options: Choice[];
  selectedId: string | null;
  selectedLabel?: string;
  onSelect: (option: Choice) => void;
  onQueryChange?: (query: string) => void;
  filterOptions?: (options: Choice[], query: string) => Choice[];
  emptyText?: string;
  placeholder?: string;
  disabled?: boolean;
};

export function Combobox({ label, options, selectedId, selectedLabel, onSelect, onQueryChange,
  filterOptions, emptyText = 'No results', placeholder, disabled = false }: ComboboxProps) {
  const inputId = useId();
  const listId = `${inputId}-list`;
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const selected = options.find((option) => option.id === selectedId);
  const visible = useMemo(() => {
    if (!searching) return options;
    return filterOptions
      ? filterOptions(options, query)
      : options.filter((option) => option.label.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  }, [options, query, searching, filterOptions]);
  const active = visible[activeIndex] && !visible[activeIndex].disabled ? activeIndex : -1;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery('');
        setSearching(false);
        setActiveIndex(-1);
        onQueryChange?.('');
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, onQueryChange]);

  function close(restore = true) {
    setOpen(false);
    setActiveIndex(-1);
    if (restore) {
      setQuery('');
      setSearching(false);
      onQueryChange?.('');
    }
  }

  function choose(option: Choice) {
    if (option.disabled) return;
    onSelect(option);
    close();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(edgeEnabledIndex(visible, event.key === 'ArrowDown' ? 'first' : 'last'));
      } else {
        setActiveIndex(active < 0
          ? edgeEnabledIndex(visible, event.key === 'ArrowDown' ? 'first' : 'last')
          : enabledIndex(visible, active, event.key === 'ArrowDown' ? 1 : -1));
      }
    } else if (event.key === 'Enter' && open && active >= 0) {
      event.preventDefault();
      choose(visible[active]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      close();
    }
  }

  return <div ref={rootRef} className="relative">
    <label htmlFor={inputId} className="mb-1 block text-sm font-medium text-gray-800">{label}</label>
    <input id={inputId} role="combobox" type="text"
      aria-autocomplete="list" aria-expanded={open} aria-controls={open ? listId : undefined}
      aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
      autoComplete="off" disabled={disabled} placeholder={placeholder}
      value={searching ? query : selectedId ? selected?.label ?? selectedLabel ?? '' : ''}
      onFocus={(event) => { setOpen(true); event.currentTarget.select(); }}
      onBlur={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node | null)) close();
      }}
      onChange={(event) => {
        const next = event.target.value;
        setQuery(next);
        setSearching(true);
        setOpen(true);
        setActiveIndex(-1);
        onQueryChange?.(next);
      }}
      onKeyDown={onKeyDown}
      className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-2 focus:outline-blue-700 disabled:bg-gray-100"
    />
    {open && !disabled && <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-gray-200 bg-white p-1 shadow-lg">
      <div id={listId} role="listbox" aria-label={label}>
        {visible.map((option, index) => <div key={option.id} id={`${listId}-${index}`} role="option"
          aria-selected={active >= 0 ? index === active : option.id === selectedId}
          aria-disabled={option.disabled || undefined}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => choose(option)}
          className={classes('cursor-pointer rounded px-3 py-2 text-sm',
            option.disabled ? 'cursor-not-allowed text-gray-400' :
              index === active ? 'bg-blue-100 text-blue-900' : 'text-gray-900 hover:bg-gray-100')}
        >{option.label}</div>)}
      </div>
      {!visible.length && <p role="status" className="px-3 py-2 text-sm text-gray-600">{emptyText}</p>}
    </div>}
  </div>;
}
