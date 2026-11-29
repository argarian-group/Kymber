import { type FormEvent, useState } from "react";
import { KeyRound } from "lucide-react";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { Modal } from "@/components/ui/Modal";
import { credentialJSON, creationOptions } from "@/features/auth/passkeys";
import { FormFooter } from "@/features/settings/components/FormFooter";
import { SettingsSection } from "@/features/settings/components/SettingsSection";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/useAction";
import { useLoadEffect } from "@/lib/useLoadEffect";
import { t } from "@/lib/i18n";

type Passkey = { id: string; name: string; created_at: string; last_used_at: string | null };
type PasskeyList = { passkeys: Passkey[] };

export function Passkeys() {
  const [passkeys, setPasskeys] = useState<Passkey[]>([]);
  const [currentPassword, setCurrentPassword] = useState("");
  const [name, setName] = useState("");
  const [challenge, setChallenge] = useState<{ id: string; credential: Record<string, unknown> } | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { pending, error, run } = useAction();

  const reload = () => api<PasskeyList>("/account/passkeys").then(({ passkeys: items }) => setPasskeys(items));
  useLoadEffect(() => api<PasskeyList>("/account/passkeys"), ({ passkeys: items }) => setPasskeys(items), setLoadError, []);

  async function add() {
    setSaved(null);
    await run(async () => {
      if (!navigator.credentials || !window.PublicKeyCredential) throw new Error(t("Passkeys are not supported by this browser."));
      const begun = await api<{ challenge_id: string; options: { challenge: string; user: { id: string }; excludeCredentials?: { id: string }[] } }>("/account/passkeys/begin", { method: "POST" });
      let credential: PublicKeyCredential | null;
      try {
        credential = await navigator.credentials.create({ publicKey: creationOptions(begun.options) }) as PublicKeyCredential | null;
      } catch (failure) {
        if (failure instanceof DOMException && failure.name === "NotAllowedError") throw new Error(t("Passkey request was cancelled or timed out."));
        throw failure;
      }
      if (!credential) throw new Error(t("The passkey was not created."));
      setChallenge({ id: begun.challenge_id, credential: credentialJSON(credential) });
      setModalOpen(true);
    });
  }

  async function finish(event: FormEvent) {
    event.preventDefault();
    if (!challenge) return;
    await run(async () => {
      await api(`/account/passkeys/finish?challenge_id=${encodeURIComponent(challenge.id)}&name=${encodeURIComponent(name)}`, { method: "POST", body: challenge.credential, headers: { "X-Kymber-Current-Password": currentPassword } });
      setCurrentPassword("");
      setName("");
      setChallenge(null);
      setModalOpen(false);
      setSaved(t("Passkey added."));
      await reload();
    });
  }

  async function remove(passkey: Passkey) {
    if (confirmingRemove !== passkey.id) {
      setConfirmingRemove(passkey.id);
      return;
    }
    await run(async () => {
      await api(`/account/passkeys/${passkey.id}`, { method: "DELETE" });
      setPasskeys(passkeys.filter(({ id }) => id !== passkey.id));
      setConfirmingRemove(null);
      setSaved(t("Passkey removed."));
    });
  }

  function closeModal() {
    setModalOpen(false);
    setCurrentPassword("");
    setName("");
    setChallenge(null);
  }

  return (
    <SettingsSection title={t("Passkeys")} description={t("Sign in without a password using a device or security key.")}>
      {loadError && <div className="p-4"><FormError message={loadError} /></div>}
      {passkeys.length > 0 ? <ul className="divide-y divide-line border-b border-line">
        {passkeys.map((passkey) => <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3" key={passkey.id}>
          <div className="min-w-0 flex-1">
            <p className="text-meta font-medium wrap-break-word">{passkey.name}</p>
            <p className="text-xs text-ink-soft">{t("Added {date}", { date: formatDate(passkey.created_at) })}</p>
          </div>
          <button className={confirmingRemove === passkey.id ? "btn btn-danger" : "btn"} type="button" disabled={pending} onClick={() => void remove(passkey)}>{confirmingRemove === passkey.id ? t("Click again to remove") : t("Remove")}</button>
        </li>)}
      </ul> : <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <span className="flex size-10 flex-none items-center justify-center rounded-panel bg-white/6 text-ink-soft ring-1 ring-line ring-inset" aria-hidden="true"><KeyRound size={18} /></span>
        <div className="min-w-0">
          <p className="text-meta font-medium">{t("No passkeys added.")}</p>
          <p className="text-xs text-ink-soft">{t("Add one to sign in without a password.")}</p>
        </div>
      </div>}
      <FormFooter error={error} saved={saved}>
        <button className="btn btn-primary" type="button" disabled={pending} onClick={() => void add()}>{pending ? t("Waiting for passkey…") : t("Add passkey")}</button>
      </FormFooter>
      {modalOpen && <Modal label={t("Add passkey")} className="max-w-md" onClose={closeModal} onCancel={closeModal}>
        <form className="grid gap-4 p-5" onSubmit={finish}>
          <h2 className="text-lg font-semibold">{t("Name your passkey")}</h2>
          <Field label={t("Passkey name")} required maxLength={80} autoFocus placeholder={t("MacBook, iPhone, security key…")} value={name} onChange={(event) => setName(event.target.value)} />
          <Field label={t("Current password")} type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
          <FormError message={error} />
          <div className="flex justify-end gap-2">
            <button className="btn" type="button" onClick={closeModal}>{t("Cancel")}</button>
            <button className="btn btn-primary" type="submit" disabled={pending || !name.trim() || currentPassword.length < 3}>
              {pending ? t("Saving…") : t("Save passkey")}
            </button>
          </div>
        </form>
      </Modal>}
    </SettingsSection>
  );
}
