import { Button } from './Button';
import { Dialog } from './Dialog';

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
  busy?: boolean;
  destructive?: boolean;
};

export function ConfirmDialog({ open, title, description, confirmLabel, onConfirm,
  onClose, busy = false, destructive = false }: ConfirmDialogProps) {
  return <Dialog open={open} title={title} onClose={onClose}
    actions={<>
      <Button onClick={onClose} disabled={busy}>Cancel</Button>
      <Button variant={destructive ? 'danger' : 'primary'} onClick={onConfirm} loading={busy}>
        {confirmLabel}
      </Button>
    </>}
  >
    <p className="text-sm text-gray-700">{description}</p>
  </Dialog>;
}
