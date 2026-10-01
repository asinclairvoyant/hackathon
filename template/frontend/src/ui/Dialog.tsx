import type { ReactNode } from 'react';
import { Dialog as RadixDialog } from 'radix-ui';

type DialogProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
};

export function Dialog({ open, title, onClose, children, actions }: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onClose(); }}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <RadixDialog.Content aria-describedby={undefined} className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-lg border border-gray-200 bg-white p-5 text-gray-900 shadow-xl focus-visible:outline-2 focus-visible:outline-blue-700">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <RadixDialog.Title className="text-lg font-semibold">{title}</RadixDialog.Title>
              <RadixDialog.Close type="button" aria-label="Close dialog"
                className="rounded-md px-3 py-1.5 text-sm text-gray-800 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-blue-700">×</RadixDialog.Close>
            </div>
            <div>{children}</div>
            {actions && <div className="flex justify-end gap-2">{actions}</div>}
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
