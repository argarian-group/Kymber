export function Field({ label, hint, ...input }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="mb-1 block text-meta font-medium">{label}{input.required && <span className="ml-1 text-ember" aria-hidden="true">*</span>}</span>
      <input className="field" {...input} />
      {hint && <span className="mt-1 block text-xs text-ink-soft">{hint}</span>}
    </label>
  );
}
