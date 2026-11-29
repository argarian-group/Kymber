import { type FormEvent, useState } from "react";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { useAuth, type User } from "@/features/auth/AuthContext";
import { AuthScreen } from "@/features/auth/components/AuthScreen";
import { RegisterForm } from "@/features/auth/components/RegisterForm";
import { assertionOptions, credentialJSON } from "@/features/auth/passkeys";
import { api } from "@/lib/api";
import { useAction } from "@/lib/useAction";
import { useLoadEffect } from "@/lib/useLoadEffect";
import { t } from "@/lib/i18n";

export function LoginPage() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { pending, error, run } = useAction();
  const passkeyAction = useAction();
  const [registering, setRegistering] = useState(false);
  const [passkeysAvailable, setPasskeysAvailable] = useState(false);

  useLoadEffect(() => api<{ available: boolean }>("/auth/passkeys/available"), ({ available }) => setPasskeysAvailable(available), () => setPasskeysAvailable(false), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      const { user } = await api<{ user: User }>("/auth/login", { method: "POST", body: { email, password } });
      signIn(user);
    });
  }

  async function signInWithPasskey() {
    await passkeyAction.run(async () => {
      if (!navigator.credentials || !window.PublicKeyCredential) throw new Error(t("Passkeys are not supported by this browser."));
      const begun = await api<{ challenge_id: string; options: { challenge: string; allowCredentials?: { id: string }[] } }>("/auth/passkeys/begin", { method: "POST" });
      let credential: PublicKeyCredential | null;
      try {
        credential = await navigator.credentials.get({ publicKey: assertionOptions(begun.options) }) as PublicKeyCredential | null;
      } catch (failure) {
        if (failure instanceof DOMException && failure.name === "NotAllowedError") throw new Error(t("Passkey request was cancelled or timed out."));
        throw failure;
      }
      if (!credential) throw new Error(t("The passkey was not accepted. Try again."));
      const { user } = await api<{ user: User }>(`/auth/passkeys/finish?challenge_id=${encodeURIComponent(begun.challenge_id)}`, { method: "POST", body: credentialJSON(credential) });
      signIn(user);
    });
  }

  if (registering) return <RegisterForm onLogIn={() => setRegistering(false)} />;

  return (
    <AuthScreen title={t("Log in to Kymber")}>
      <form className="grid gap-4" onSubmit={submit}>
        <Field label={t("Email")} type="email" autoComplete="email" required autoFocus value={email} onChange={(event) => setEmail(event.target.value)} />
        <Field label={t("Password")} type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
        <FormError message={error} />
        <button className="btn btn-primary justify-center" type="submit" disabled={pending}>
          {pending ? t("Logging in…") : t("Log in")}
        </button>
      </form>
      {passkeysAvailable && <div className="mt-4 grid gap-3">
        <div className="flex items-center gap-3 text-ink-faint" aria-hidden="true"><span className="h-px flex-1 bg-line" /><span className="text-xs">{t("or")}</span><span className="h-px flex-1 bg-line" /></div>
        <FormError message={passkeyAction.error} />
        <button className="btn justify-center" type="button" disabled={passkeyAction.pending} onClick={() => void signInWithPasskey()}>
          {passkeyAction.pending ? t("Waiting for passkey…") : t("Log in with a passkey")}
        </button>
      </div>}
      <p className="mt-4 text-meta text-ink-soft">
        {t("New to Kymber?")}{" "}
        <button className="text-button" type="button" onClick={() => setRegistering(true)}>
          {t("Create account")}
        </button>
      </p>
    </AuthScreen>
  );
}
