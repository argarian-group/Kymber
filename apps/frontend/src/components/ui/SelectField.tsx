import { ChevronDown, Check } from "lucide-react";
import { Children, useEffect, useRef, useState, type ReactElement, type ReactNode, type SelectHTMLAttributes } from "react";

type Option = ReactElement<{ value?: string; disabled?: boolean; children?: ReactNode }>;

export function SelectField({ label, children, className, value, defaultValue, disabled, onChange, ...select }: { label?: string } & SelectHTMLAttributes<HTMLSelectElement>) {
  const options = Children.toArray(children).filter((child): child is Option => typeof child === "object" && child !== null && "props" in child && (child as Option).type === "option");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const current = String(value ?? defaultValue ?? options.find((option) => !option.props.disabled)?.props.value ?? "");
  const selected = options.find((option) => String(option.props.value ?? option.props.children) === current);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function choose(option: Option) {
    if (option.props.disabled) return;
    onChange?.({ target: { value: String(option.props.value ?? option.props.children) } } as React.ChangeEvent<HTMLSelectElement>);
    setOpen(false);
  }

  function keyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape") setOpen(false);
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => (index + step + options.length) % options.length);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open) choose(options[active]); else setOpen(true);
    }
  }

  return (
    <div className="block">
      {label && <span className="mb-1 block text-meta font-medium">{label}</span>}
      <div className="relative" ref={root}>
        <button type="button" id={select.id} className={`field flex w-full items-center justify-between gap-3 text-left ${className ?? ""}`} disabled={disabled} aria-label={select["aria-label"] ?? label} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((shown) => !shown)} onKeyDown={keyDown}>
          <span className="truncate">{selected?.props.children ?? options[0]?.props.children}</span><ChevronDown className="flex-none text-ink-soft" size={16} aria-hidden="true" />
        </button>
        {open && <ul className="absolute z-50 mt-1 max-h-60 w-full overflow-auto rounded-control border border-line-strong bg-sunken p-1 shadow-xl" role="listbox" aria-label={label}>
          {options.map((option, index) => {
            const optionValue = String(option.props.value ?? option.props.children);
            const activeOption = current === optionValue;
            return <li key={`${optionValue}-${index}`} role="option" aria-selected={activeOption} aria-disabled={option.props.disabled} className={`flex cursor-pointer items-center justify-between rounded-control px-3 py-2 text-meta ${option.props.disabled ? "cursor-not-allowed opacity-50" : "hover:bg-white/6"}`} onMouseEnter={() => setActive(index)} onClick={() => choose(option)}>{option.props.children}{activeOption && <Check size={15} className="text-ink" aria-hidden="true" />}</li>;
          })}
        </ul>}
      </div>
    </div>
  );
}
