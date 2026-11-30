import { Eye, EyeOff, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CopyField } from "@/components/ui/CopyField";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { LoadError } from "@/components/ui/LoadError";
import { Modal } from "@/components/ui/Modal";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { useProjects } from "@/features/projects/ProjectsContext";
import { useProjectOutlet } from "@/features/projects/useProjectOutlet";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useAction } from "@/lib/useAction";
import { useLoadEffect } from "@/lib/useLoadEffect";

type SavedPassword = { id: string; name: string; username: string; url: string; notes: string; updated_at: string };
type Draft = { id?: string; name: string; username: string; url: string; notes: string; password: string };

const emptyDraft: Draft = { name: "", username: "", url: "", notes: "", password: "" };

export function ProjectPasswordsPage() {
  const { project, workspace } = useProjectOutlet();
  const { can } = useProjects();
  const path = `/workspaces/${workspace.id}/projects/${project.id}/passwords`;
  const [passwords, setPasswords] = useState<SavedPassword[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const { pending, error, setError, run } = useAction();
  const allowed = can("passwords.manage");

  useLoadEffect(
    () => (allowed ? api<{ passwords: SavedPassword[] }>(path) : Promise.resolve({ passwords: [] })),
    (response) => {
      setPasswords(response.passwords);
      setLoadError(null);
    },
    setLoadError,
    [path, attempt, allowed],
  );

  const reload = () => setAttempt((value) => value + 1);

  if (!allowed) return <EmptyState title={t("No access to passwords")} description={t("Ask someone who manages members to give your role the Manage passwords permission.")} />;
  if (loadError && !passwords) return <LoadError title={t("Could not load passwords")} message={loadError} onRetry={reload} />;
  if (!passwords) return <PageSkeleton />;

  async function toggle(id: string) {
    if (id in revealed) {
      const { [id]: _, ...rest } = revealed;
      setRevealed(rest);
      return;
    }
    await run(async () => {
      const { password } = await api<{ password: string }>(`${path}/${id}/reveal`);
      setRevealed((current) => ({ ...current, [id]: password }));
    });
  }

  function remove(item: SavedPassword) {
    if (!window.confirm(t("Delete the password {name}?", { name: item.name }))) return;
    void run(async () => {
      await api(`${path}/${item.id}`, { method: "DELETE" });
      reload();
    });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const { id, ...body } = draft;
    const saved = await run(async () => {
      await api(id ? `${path}/${id}` : path, { method: id ? "PUT" : "POST", body });
    });
    if (!saved) return;
    if (id) {
      const { [id]: _, ...rest } = revealed;
      setRevealed(rest);
    }
    setDraft(null);
    reload();
  }

  function open(next: Draft) {
    setError(null);
    setDraft(next);
  }

  const term = query.trim().toLowerCase();
  const visible = passwords.filter(({ name, username, url }) => [name, username, url].some((value) => value.toLowerCase().includes(term)));

  return (
    <div className="grid min-w-0 gap-4 px-4 py-6 md:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="section-title">{t("Passwords")}</h2>
        {passwords.length > 0 && (
          <label className="relative min-w-40 flex-1 sm:max-w-xs">
            <span className="sr-only">{t("Search passwords")}</span>
            <Search className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-faint" aria-hidden="true" size={15} />
            <input className="field pl-8" type="search" placeholder={t("Search")} value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
        )}
        <button className="btn btn-primary ml-auto" type="button" onClick={() => open(emptyDraft)}>
          <Plus aria-hidden="true" size={15} />
          {t("New password")}
        </button>
      </div>
      {!draft && <FormError message={error} />}
      {passwords.length === 0 ? (
        <EmptyState title={t("No passwords yet")} description={t("Save the logins this project uses, like dashboards, registrars and API accounts. They are stored encrypted.")} />
      ) : visible.length === 0 ? (
        <EmptyState title={t("No passwords match \"{query}\"", { query: query.trim() })} />
      ) : (
        <ul className="grid gap-2">
          {visible.map((item) => (
            <li className="grid gap-3 rounded-panel bg-raised p-3" key={item.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium wrap-break-word">{item.name}</p>
                  {item.username && <p className="text-meta wrap-break-word text-ink-soft">{item.username}</p>}
                  {item.url && (
                    <a className="focus-ring block truncate rounded-sm text-meta text-seafoam hover:underline" href={/^https?:\/\//i.test(item.url) ? item.url : `https://${item.url}`} target="_blank" rel="noreferrer noopener">
                      {item.url}
                    </a>
                  )}
                </div>
                <div className="flex flex-none gap-1">
                  <button className="btn size-9 justify-center px-0" type="button" disabled={pending} aria-label={item.id in revealed ? t("Hide {name}", { name: item.name }) : t("Show {name}", { name: item.name })} title={item.id in revealed ? t("Hide") : t("Show")} onClick={() => toggle(item.id)}>
                    {item.id in revealed ? <EyeOff aria-hidden="true" size={15} /> : <Eye aria-hidden="true" size={15} />}
                  </button>
                  <button className="btn size-9 justify-center px-0" type="button" disabled={pending} aria-label={t("Edit {name}", { name: item.name })} title={t("Edit")} onClick={() => open({ id: item.id, name: item.name, username: item.username, url: item.url, notes: item.notes, password: "" })}>
                    <Pencil aria-hidden="true" size={15} />
                  </button>
                  <button className="btn size-9 justify-center px-0" type="button" disabled={pending} aria-label={t("Delete {name}", { name: item.name })} title={t("Delete")} onClick={() => remove(item)}>
                    <Trash2 aria-hidden="true" size={15} />
                  </button>
                </div>
              </div>
              {item.id in revealed && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {item.username && <CopyField label={t("Username for {name}", { name: item.name })} value={item.username} />}
                  <CopyField label={t("Password for {name}", { name: item.name })} value={revealed[item.id]} secret />
                </div>
              )}
              {item.id in revealed && item.notes && <p className="text-meta whitespace-pre-wrap wrap-break-word text-ink-soft">{item.notes}</p>}
            </li>
          ))}
        </ul>
      )}
      {draft && (
        <Modal label={draft.id ? t("Edit password") : t("New password")} className="max-w-lg" onClose={() => setDraft(null)} onCancel={() => setDraft(null)}>
          <form className="grid gap-4 p-4" onSubmit={save}>
            <h2 className="section-title">{draft.id ? t("Edit password") : t("New password")}</h2>
            <Field label={t("Name")} required autoFocus maxLength={120} placeholder="Cloudflare" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            <Field label={t("Username or email")} maxLength={255} autoComplete="off" value={draft.username} onChange={(event) => setDraft({ ...draft, username: event.target.value })} />
            <Field label={t("Password")} type="password" required={!draft.id} maxLength={4096} autoComplete="new-password" hint={draft.id ? t("Leave empty to keep the current password.") : undefined} value={draft.password} onChange={(event) => setDraft({ ...draft, password: event.target.value })} />
            <Field label={t("URL")} maxLength={2048} placeholder="https://dash.cloudflare.com" value={draft.url} onChange={(event) => setDraft({ ...draft, url: event.target.value })} />
            <label className="block">
              <span className="mb-1 block text-meta font-medium">{t("Notes")}</span>
              <textarea className="field min-h-24" maxLength={10000} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
            </label>
            <FormError message={error} />
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary" type="submit" disabled={pending}>{t("Save")}</button>
              <button className="btn ml-auto" type="button" onClick={() => setDraft(null)}>{t("Cancel")}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
