import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { classes } from './classes';

export type TabItem = { id: string; label: string; content: ReactNode; disabled?: boolean };

type TabsProps = { items: TabItem[]; activeId: string; onChange: (id: string) => void; label?: string };

export function Tabs({ items, activeId, onChange, label = 'Sections' }: TabsProps) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const groupId = useId();
  const active = items.find((item) => item.id === activeId && !item.disabled);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const enabled = items.map((item, i) => item.disabled ? -1 : i).filter((i) => i >= 0);
    if (!enabled.length) return;
    const position = enabled.indexOf(index);
    const next = event.key === 'Home' ? enabled[0]
      : event.key === 'End' ? enabled[enabled.length - 1]
      : event.key === 'ArrowRight' ? enabled[(position + 1) % enabled.length]
      : enabled[(position - 1 + enabled.length) % enabled.length];
    onChange(items[next].id);
    buttons.current[next]?.focus();
  }

  return (
    <div>
      <div role="tablist" aria-label={label} className="flex gap-1 border-b border-gray-200">
        {items.map((item, index) => (
          <button key={item.id} ref={(node) => { buttons.current[index] = node; }} type="button"
            id={`${groupId}-tab-${item.id}`} role="tab" aria-selected={item.id === activeId}
            aria-controls={`${groupId}-panel-${item.id}`} tabIndex={item.id === activeId ? 0 : -1}
            disabled={item.disabled} onClick={() => onChange(item.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={classes('border-b-2 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-blue-700',
              item.id === activeId ? 'border-blue-700 font-semibold text-blue-800' : 'border-transparent text-gray-600 hover:text-gray-900')}
          >{item.label}</button>
        ))}
      </div>
      {active && <div id={`${groupId}-panel-${active.id}`} role="tabpanel" aria-labelledby={`${groupId}-tab-${active.id}`}
        tabIndex={0} className="py-4">{active.content}</div>}
    </div>
  );
}
