import { DropdownMenu } from 'radix-ui';

type ActionMenuItem = {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
};

type ActionMenuProps = {
  label: string;
  items: ActionMenuItem[];
};

export function ActionMenu({ label, items }: ActionMenuProps) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="rounded border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 hover:bg-gray-50">
        {label}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={4} className="z-50 min-w-40 rounded border border-gray-200 bg-white p-1 shadow-lg">
          {items.map((item, index) => (
            <DropdownMenu.Item
              key={`${item.label}-${index}`}
              disabled={item.disabled}
              onSelect={item.onSelect}
              className="cursor-default rounded px-3 py-2 text-sm text-gray-900 outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-gray-100"
            >
              {item.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
