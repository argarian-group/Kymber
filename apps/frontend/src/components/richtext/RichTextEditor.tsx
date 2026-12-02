import { EditorContent, useEditor } from "@tiptap/react";
import { useState } from "react";
import { richTextExtensions, toEditorHTML } from "@/components/richtext/richText";
import { RichTextToolbar } from "@/components/richtext/RichTextToolbar";
import { api, errorMessage } from "@/lib/api";
import { t } from "@/lib/i18n";

type RichTextEditorProps = {
  label: string;
  placeholder: string;
  initial: string;
  limit: number;
  size: string;
  autoFocus?: boolean;
  imagePath: string;
  value: string;
  onChange: (html: string) => void;
};

export function RichTextEditor({ label, placeholder, initial, limit, size, autoFocus = false, imagePath, value, onChange }: RichTextEditorProps) {
  const [uploadError, setUploadError] = useState("");

  async function uploadImage(file: File) {
    try {
      const { url } = await api<{ url: string }>(`${imagePath}/task-images`, { method: "POST", file });
      setUploadError("");
      editor?.chain().focus().setImage({ src: url }).run();
    } catch (error) {
      setUploadError(errorMessage(error));
    }
  }

  function firstImage(files?: FileList | null) {
    return Array.from(files ?? []).find((file) => file.type.startsWith("image/"));
  }

  const editor = useEditor({
    extensions: richTextExtensions({ placeholder }),
    content: toEditorHTML(initial),
    autofocus: autoFocus ? "end" : false,
    editorProps: {
      handlePaste: (_view, event) => {
        const file = firstImage(event.clipboardData?.files);
        if (file) void uploadImage(file);
        return Boolean(file);
      },
      handleDrop: (_view, event) => {
        const file = firstImage(event.dataTransfer?.files);
        if (file) {
          event.preventDefault();
          void uploadImage(file);
        }
        return Boolean(file);
      },
      attributes: { class: `rich-text focus:outline-none px-3 py-2 ${size}`, "aria-label": label, role: "textbox", "aria-multiline": "true" },
    },
    onUpdate: ({ editor: current }) => onChange(current.isEmpty ? "" : current.getHTML()),
  });

  return (
    <div
      className="rounded-control border border-line-strong bg-sunken/60 focus-within:border-seafoam"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      {editor && <RichTextToolbar editor={editor} onUploadImage={uploadImage} />}
      <EditorContent editor={editor} />
      {uploadError && (
        <p className="border-t border-line px-3 py-1.5 text-xs text-ember" role="alert">
          {uploadError}
        </p>
      )}
      {value.length > limit && (
        <p className="border-t border-line px-3 py-1.5 text-xs text-ember" role="alert">
          {t("This text is too long to save. Remove some content or formatting.")}
        </p>
      )}
    </div>
  );
}
