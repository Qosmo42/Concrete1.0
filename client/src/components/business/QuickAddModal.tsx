import { Modal } from '@/components/ui/Modal';
import { useCreateTx, useUpdateTx } from '@/hooks/queries';
import { useUIStore } from '@/stores/uiStore';
import type { Transaction } from '@/types';
import { TransactionForm } from './TransactionForm';

/** 全局快捷记账弹窗（由顶部按钮或快捷键 N 打开） */
export function QuickAddModal() {
  const open = useUIStore((s) => s.quickAddOpen);
  const setOpen = useUIStore((s) => s.setQuickAddOpen);
  const create = useCreateTx();

  return (
    <Modal open={open} onOpenChange={setOpen} title="快捷记账" description="金额将以“分”为单位精确存储">
      {open && (
        <TransactionForm
          submitting={create.isPending}
          onCancel={() => setOpen(false)}
          onSubmit={(data) => create.mutate(data, { onSuccess: () => setOpen(false) })}
        />
      )}
    </Modal>
  );
}

/** 编辑流水弹窗 */
export function EditTxModal({ tx, onClose }: { tx: Transaction | null; onClose: () => void }) {
  const update = useUpdateTx();
  return (
    <Modal open={!!tx} onOpenChange={(o) => !o && onClose()} title="编辑流水">
      {tx && (
        <TransactionForm
          initial={tx}
          submitting={update.isPending}
          onCancel={onClose}
          onSubmit={(body) => update.mutate({ id: tx.id, body }, { onSuccess: onClose })}
        />
      )}
    </Modal>
  );
}
