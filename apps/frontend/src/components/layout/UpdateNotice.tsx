import { ArrowUpCircle, X } from "lucide-react";
import { useEffect, useState } from "react";
import { CopyField } from "@/components/ui/CopyField";
import { useCurrentUser } from "@/features/auth/AuthContext";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";

const dismissedKey = "kymber.update-dismissed";
const updateCommand = "cd /opt/kymber && docker compose pull && docker compose up -d";

export function UpdateNotice({ compact = false }: { compact?: boolean }) {
  const user = useCurrentUser();
  const [latest, setLatest] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(dismissedKey));

  useEffect(() => {
    if (!user.is_root) return;
    let active = true;
    api<{ latest: string; update_available: boolean }>("/settings/update")
      .then((response) => { if (active && response.update_available) setLatest(response.latest); })
      .catch(() => {});
    return () => { active = false; };
  }, [user.is_root]);

  if (!latest || dismissed === latest) return null;

  function dismiss() {
    localStorage.setItem(dismissedKey, latest!);
    setDismissed(latest);
  }

  if (compact) {
    return (
      <div className="flex flex-none justify-center p-2">
        <span className="text-seafoam" title={t("Kymber {version} is available", { version: latest })} role="status">
          <ArrowUpCircle aria-label={t("Kymber {version} is available", { version: latest })} size={20} />
        </span>
      </div>
    );
  }

  return (
    <div className="mx-3 grid flex-none gap-2 rounded-panel border border-line bg-raised p-3" role="status">
      <div className="flex items-start gap-2">
        <ArrowUpCircle className="mt-0.5 flex-none text-seafoam" aria-hidden="true" size={16} />
        <p className="min-w-0 flex-1 text-meta font-medium">{t("Kymber {version} is available", { version: latest })}</p>
        <button className="focus-ring -m-1 cursor-pointer rounded-sm p-1 text-ink-soft hover:text-ink" type="button" aria-label={t("Dismiss")} onClick={dismiss}>
          <X aria-hidden="true" size={14} />
        </button>
      </div>
      <CopyField label={t("Run on the server")} value={updateCommand} />
    </div>
  );
}
