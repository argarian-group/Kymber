import { ArrowUpCircle, X } from "lucide-react";
import { useEffect, useState } from "react";
import { UpdateDialog } from "@/components/layout/UpdateDialog";
import { useCurrentUser } from "@/features/auth/AuthContext";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";

const dismissedKey = "kymber.update-dismissed";

export function UpdateNotice({ compact = false }: { compact?: boolean }) {
  const user = useCurrentUser();
  const [latest, setLatest] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(dismissedKey));
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!user.is_root) return;
    let active = true;
    const check = () => api<{ latest: string; update_available: boolean }>("/settings/update")
      .then((response) => { if (active && response.update_available) setLatest(response.latest); })
      .catch(() => {});
    check();
    const timer = window.setInterval(check, 15 * 60 * 1000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user.is_root]);

  if (!latest || dismissed === latest) return null;

  function dismiss() {
    localStorage.setItem(dismissedKey, latest!);
    setDismissed(latest);
  }

  const label = t("Kymber {version} is available", { version: latest });
  const dialog = open && <UpdateDialog version={latest} onClose={() => setOpen(false)} />;

  if (compact) {
    return (
      <div className="flex flex-none justify-center p-2">
        <button className="focus-ring cursor-pointer rounded-sm text-seafoam" type="button" title={label} aria-label={label} onClick={() => setOpen(true)}>
          <ArrowUpCircle aria-hidden="true" size={20} />
        </button>
        {dialog}
      </div>
    );
  }

  return (
    <div className="mx-3 grid flex-none gap-3 rounded-panel border border-line bg-raised p-3" role="status">
      <div className="flex items-start gap-2">
        <ArrowUpCircle className="mt-0.5 flex-none text-seafoam" aria-hidden="true" size={16} />
        <p className="min-w-0 flex-1 text-meta font-medium">{label}</p>
        <button className="focus-ring -m-1 cursor-pointer rounded-sm p-1 text-ink-soft hover:text-ink" type="button" aria-label={t("Dismiss")} onClick={dismiss}>
          <X aria-hidden="true" size={14} />
        </button>
      </div>
      <button className="btn btn-primary w-full justify-center" type="button" onClick={() => setOpen(true)}>{t("Install now")}</button>
      {dialog}
    </div>
  );
}
