import { Paperclip, Trash2 } from "lucide-react";
import { useRef } from "react";
import { FormError } from "@/components/ui/FormError";
import { type TaskAttachment } from "@/features/projects/tasks";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useAction } from "@/lib/useAction";

function sizeLabel(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function TaskAttachments({
  attachments,
  path,
  taskPath,
  onChanged,
}: {
  attachments: TaskAttachment[];
  path: string;
  taskPath: string;
  onChanged: () => void;
}) {
  const { error, pending, run } = useAction();
  const input = useRef<HTMLInputElement>(null);

  return (
    <section aria-labelledby="task-attachments">
      <div className="mb-2 flex items-center justify-between">
        <h3 id="task-attachments" className="font-medium">
          {t("Files")}
        </h3>
        <button
          className="btn"
          type="button"
          disabled={pending}
          onClick={() => input.current?.click()}
        >
          <Paperclip aria-hidden="true" size={14} />
          {t("Attach file")}
        </button>
        <input
          ref={input}
          className="hidden"
          type="file"
          multiple
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            void run(async () => {
              try {
                for (const file of files)
                  await api(
                    `${taskPath}/attachments?name=${encodeURIComponent(file.name)}`,
                    { method: "POST", file },
                  );
              } finally {
                onChanged();
              }
            });
          }}
        />
      </div>
      <FormError message={error} />
      {attachments.length > 0 && (
        <ul className="grid gap-0.5">
          {attachments.map((attachment) => (
            <li
              className="flex min-h-9 items-center gap-2 rounded-control pl-1 hover:bg-white/5"
              key={attachment.id}
            >
              <a
                className="min-w-0 flex-1 truncate focus-ring rounded-sm hover:underline"
                href={`/api${path}/task-attachments/${attachment.id}`}
                download={attachment.name}
              >
                {attachment.name}
              </a>
              <span className="flex-none text-xs text-ink-soft tabular-nums">
                {sizeLabel(attachment.size)}
              </span>
              <button
                className="btn min-h-7 border-transparent px-1.5"
                type="button"
                aria-label={t("Delete file {name}", { name: attachment.name })}
                onClick={() =>
                  void run(async () => {
                    await api(`${path}/task-attachments/${attachment.id}`, {
                      method: "DELETE",
                    });
                    onChanged();
                  })
                }
              >
                <Trash2 aria-hidden="true" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
