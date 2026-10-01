import type { ReactNode } from 'react';
import { Tabs } from 'radix-ui';

type SectionTab = {
  value: string;
  label: string;
  content: ReactNode;
};

type SectionTabsProps = {
  tabs: SectionTab[];
  value?: string;
  onValueChange?: (value: string) => void;
  ariaLabel?: string;
};

export function SectionTabs({ tabs, value, onValueChange, ariaLabel = 'Sections' }: SectionTabsProps) {
  if (tabs.length === 0) return null;

  return (
    <Tabs.Root value={value} defaultValue={tabs[0].value} onValueChange={onValueChange}>
      <Tabs.List className="flex gap-1 border-b border-gray-200" aria-label={ariaLabel}>
        {tabs.map((tab) => (
          <Tabs.Trigger
            key={tab.value}
            value={tab.value}
            className="rounded-t px-3 py-2 text-sm text-gray-700 outline-none hover:bg-gray-50 data-[state=active]:border-b-2 data-[state=active]:border-blue-600 data-[state=active]:text-blue-700"
          >
            {tab.label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {tabs.map((tab) => <Tabs.Content key={tab.value} value={tab.value} className="pt-4">{tab.content}</Tabs.Content>)}
    </Tabs.Root>
  );
}
