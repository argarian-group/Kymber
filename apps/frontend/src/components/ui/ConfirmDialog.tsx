import { useState } from "react";
import { t } from "@/lib/i18n";
import { Modal } from "@/components/ui/Modal";

export function ConfirmDialog({ title, message, confirmLabel = title, danger = false, error, onConfirm, onClose }: { title: string; message: string; confirmLabel?: string; danger?: boolean; error?: string | null; onConfirm: () => unknown; onClose: () => void }) {
  const [working, setWorking] = useState(false);

  async function confirm() {
    setWorking(true);
    try {
      if (await onConfirm() !== false) onClose();
    } finally {
      setWorking(false);
    }
  }
  return (
    <Modal label={title} className="max-w-md" onClose={onClose}>
      <div className="grid gap-4 p-5">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-meta text-ink-soft">{message}</p>
        {error && <p className="text-meta text-ember" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className="btn" type="button" disabled={working} onClick={onClose}>{t("Cancel")}</button>
          <button className={danger ? "btn btn-danger" : "btn btn-primary"} type="button" disabled={working} onClick={() => void confirm()}>{working ? t("Working…") : confirmLabel}</button>
        </div>
      </div>
    </Modal>
  );
}
