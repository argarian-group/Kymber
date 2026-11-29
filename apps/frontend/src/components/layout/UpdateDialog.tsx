import { CheckCircle2, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { CopyField } from "@/components/ui/CopyField";
import { FormError } from "@/components/ui/FormError";
import { Modal } from "@/components/ui/Modal";
import { api, errorMessage } from "@/lib/api";
import { t } from "@/lib/i18n";

type Step = "choose" | "manual" | "running" | "done" | "failed";

const installCommand = "curl -fsSL https://raw.githubusercontent.com/argarian-group/Kymber/main/install.sh | sudo bash";

export function UpdateDialog({ version, onClose }: { version: string; onClose: () => void }) {
  const [step, setStep] = useState<Step>("choose");
  const [log, setLog] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (step !== "running") return;
    const started = Date.now();
    const timer = window.setInterval(async () => {
      const current = await api<{ current: string }>("/settings/update").catch(() => null);
      if (current?.current === version) {
        setStep("done");
        window.setTimeout(() => window.location.reload(), 1500);
        return;
      }
      const response = await api<{ log: string }>("/settings/update/log").catch(() => null);
      if (response) setLog(response.log);
      if (response?.log.includes("KYMBER_UPDATE_FAILED")) setStep("failed");
      else if (Date.now() - started > 6 * 60_000) {
        setError(t("The update is taking too long. Check ~/.local/share/kymber/update.log on the server."));
        setStep("failed");
      }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [step, version]);

  async function start() {
    setError(null);
    try {
      await api("/settings/update", { method: "POST" });
      setLog("");
      setStep("running");
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  const busy = step === "running" || step === "done";
  const lines = log.split("\n").filter((line) => line && !line.startsWith("KYMBER_UPDATE_"));

  return (
    <Modal label={t("Update Kymber")} className="max-w-lg" onClose={onClose} onCancel={(event) => busy && event.preventDefault()}>
      <div className="grid gap-4 p-4">
        <div>
          <h2 className="section-title">{t("Update to {version}", { version })}</h2>
          <p className="mt-1 text-meta text-ink-soft">{t("A copy of the database is saved first. Your apps keep running; the panel is unavailable for a moment.")}</p>
        </div>

        {step === "choose" && (
          <>
            <FormError message={error} />
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary" type="button" onClick={start}>{t("Update now")}</button>
              <button className="btn" type="button" onClick={() => setStep("manual")}>{t("Install manually")}</button>
              <button className="btn ml-auto" type="button" onClick={onClose}>{t("Cancel")}</button>
            </div>
          </>
        )}

        {step === "manual" && (
          <>
            <p className="text-meta">{t("Connect to the server over SSH and run:")}</p>
            <CopyField label={t("Installer")} value={installCommand} />
            <p className="text-xs text-ink-soft">{t("The installer keeps your settings and data, and updates Kymber in place.")}</p>
            <div className="flex flex-wrap gap-2">
              <button className="btn" type="button" onClick={() => setStep("choose")}>{t("Back")}</button>
              <button className="btn ml-auto" type="button" onClick={onClose}>{t("Close")}</button>
            </div>
          </>
        )}

        {busy && (
          <p className="flex items-center gap-2 text-meta font-medium" role="status">
            {step === "done"
              ? <><CheckCircle2 className="text-ok" aria-hidden="true" size={16} />{t("Updated. Reloading…")}</>
              : <><LoaderCircle className="animate-spin text-seafoam" aria-hidden="true" size={16} />{lines.at(-1) ?? t("Starting the update…")}</>}
          </p>
        )}

        {step === "failed" && (
          <>
            <FormError message={error ?? t("The update failed. The database copy is in ~/.local/share/kymber on the server.")} />
            {lines.length > 0 && <pre className="max-h-48 overflow-auto rounded-control bg-sunken p-3 text-xs text-ink-soft">{lines.join("\n")}</pre>}
            <div className="flex flex-wrap gap-2">
              <button className="btn" type="button" onClick={() => setStep("manual")}>{t("Install manually")}</button>
              <button className="btn ml-auto" type="button" onClick={onClose}>{t("Close")}</button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
