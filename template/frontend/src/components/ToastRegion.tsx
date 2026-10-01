import { Toast } from 'radix-ui';

export type ToastMessage = {
  id: string;
  title: string;
  description?: string;
};

type ToastRegionProps = {
  messages: ToastMessage[];
  onDismiss: (id: string) => void;
};

export function ToastRegion({ messages, onDismiss }: ToastRegionProps) {
  return (
    <Toast.Provider>
      {messages.map((message) => (
        <Toast.Root
          key={message.id}
          open
          onOpenChange={(open) => { if (!open) onDismiss(message.id); }}
          className="rounded border border-gray-200 bg-white p-4 shadow-lg"
        >
          <Toast.Title className="font-medium text-gray-900">{message.title}</Toast.Title>
          {message.description && <Toast.Description className="mt-1 text-sm text-gray-600">{message.description}</Toast.Description>}
          <Toast.Close aria-label="Dismiss notification" className="mt-2 text-sm text-blue-700">Dismiss</Toast.Close>
        </Toast.Root>
      ))}
      <Toast.Viewport className="fixed bottom-4 right-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2" />
    </Toast.Provider>
  );
}
