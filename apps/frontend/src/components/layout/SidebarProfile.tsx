import { ChevronsUpDown } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useCurrentUser } from "@/features/auth/AuthContext";
import { api } from "@/lib/api";
import { LogoutButton } from "./LogoutButton";
import { t } from "@/lib/i18n";

export function SidebarProfile({ compact = false }: { compact?: boolean }) {
  const user = useCurrentUser();
  const menuId = useId();
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    let active = true;
    api<{ avatar_url: string }>("/account/avatar")
      .then(({ avatar_url }) => active && setAvatarUrl(avatar_url))
      .catch(() => active && setAvatarFailed(true));
    return () => { active = false; };
  }, [user.email]);

  const avatar = avatarUrl && !avatarFailed
    ? <img className="size-10 flex-none rounded-full bg-seafoam object-cover ring-1 ring-line-strong" src={avatarUrl} alt="" width="40" height="40" onError={() => setAvatarFailed(true)} />
    : <span className="flex size-10 flex-none items-center justify-center rounded-full bg-seafoam/15 text-sm font-semibold text-seafoam ring-1 ring-seafoam/20" aria-hidden="true">{user.username[0].toUpperCase()}</span>;

  return (
    <div className={`relative flex-none ${compact ? "p-2" : "p-3"}`}>
      <button
        className={`flex w-full cursor-pointer items-center gap-3 rounded-control ${compact ? "justify-center p-1" : "p-2"} text-left transition-colors duration-150 hover:bg-white/5 focus-ring`}
        type="button"
        title={compact ? user.username : undefined}
        popoverTarget={menuId}
        aria-haspopup="dialog"
      >
        {avatarUrl && !avatarFailed && <img
          className="size-7 flex-none rounded-full bg-seafoam object-cover"
          src={avatarUrl}
          alt=""
          width="28"
          height="28"
          onError={() => setAvatarFailed(true)}
        />}
        {(avatarFailed || !avatarUrl) && <span className="flex size-7 flex-none items-center justify-center rounded-full bg-seafoam text-xs font-semibold text-on-accent" aria-hidden="true">
          {user.username[0].toUpperCase()}
        </span>}
        <span className={compact ? "sr-only" : "min-w-0 flex-1"}>
          <strong className="flex min-w-0 items-center gap-1.5 text-meta font-medium">
            <span className="truncate">{user.username}</span>
            {user.is_root && <span className="flex-none rounded bg-white/10 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-white">Root</span>}
          </strong>
          <span className="block truncate text-xs text-ink-soft">{user.email}</span>
        </span>
        {!compact && <ChevronsUpDown className="flex-none text-ink-faint" aria-hidden="true" size={16} />}
      </button>
      <div
        id={menuId}
        className={`pop-in inset-auto bottom-18 m-0 overflow-hidden rounded-panel border border-line-strong bg-raised text-ink shadow-xl ${compact ? "left-18 w-50" : "left-3 w-[calc(var(--sidebar-width)-1.5rem)]"}`}
        popover="auto"
        role="dialog"
        aria-label={t("Profile")}
      >
        <div className="flex min-w-0 items-center gap-3 bg-white/[0.025] p-4">
          {avatar}
          <div className="min-w-0">
            <p className="flex min-w-0 items-center gap-1.5 text-meta font-semibold">
              <span className="truncate">{user.username}</span>
              {user.is_root && <span className="flex-none rounded bg-white/10 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-white">Root</span>}
            </p>
            <p className="truncate text-xs text-ink-soft">{user.email}</p>
          </div>
        </div>
        <div className="border-t border-line p-3">
          <LogoutButton className="btn-danger w-full justify-center" />
        </div>
      </div>
    </div>
  );
}
