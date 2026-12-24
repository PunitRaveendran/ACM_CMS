import { FormEvent, ReactNode, useState } from "react";
import { FolderOpen, X } from "lucide-react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...p
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "danger" | "soft" | "outline";
  size?: "sm" | "md" | "lg";
}) {
  const styles = {
    primary:
      "bg-[#0A84FF] text-white hover:bg-[#0070DF] active:bg-[#0060BF] font-semibold shadow-xs",
    soft:
      "bg-surface text-bone border border-hairline hover:border-border-hover hover:bg-raised font-medium",
    ghost:
      "bg-transparent text-secondary hover:text-bone hover:bg-raised font-medium",
    outline:
      "border border-hairline bg-surface text-bone hover:border-border-hover hover:bg-raised font-medium",
    danger:
      "border border-[#E5484D] text-[#E5484D] hover:bg-[#E5484D]/10 bg-transparent font-medium",
  }[variant];

  const sizes = {
    sm: "px-2.5 py-1 text-xs gap-1.5 rounded-lg",
    md: "px-3.5 py-2 text-sm gap-2 rounded-xl",
    lg: "px-4.5 py-2.5 text-base gap-2 rounded-xl",
  }[size];

  return (
    <button
      {...p}
      className={cx(
        "inline-flex items-center justify-center font-sans transition duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 select-none",
        styles,
        sizes,
        className
      )}
    />
  );
}

export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input
    {...p}
    className={cx(
      "w-full rounded-xl border border-hairline bg-surface px-3.5 py-2 font-sans text-sm text-bone transition duration-150 placeholder:text-dimmed outline-none focus-visible:outline-2 focus-visible:outline-[#0A84FF]",
      p.className
    )}
  />
);

export const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea
    {...p}
    className={cx(
      "w-full rounded-xl border border-hairline bg-surface px-3.5 py-2 font-sans text-sm text-bone transition duration-150 placeholder:text-dimmed outline-none focus-visible:outline-2 focus-visible:outline-[#0A84FF]",
      p.className
    )}
  />
);

export const Select = (p: React.SelectHTMLAttributes<HTMLSelectElement>) => (
  <select
    {...p}
    className={cx(
      "rounded-xl border border-hairline bg-surface px-3 py-2 font-sans text-sm text-bone transition duration-150 outline-none focus-visible:outline-2 focus-visible:outline-[#0A84FF] cursor-pointer",
      p.className
    )}
  />
);

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-secondary">
        <span>{label}</span>
        {hint && <span className="text-dimmed font-normal">{hint}</span>}
      </div>
      {children}
    </label>
  );
}

export const Card = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div
    className={cx(
      "rounded-2xl border border-hairline bg-surface p-5 text-bone transition duration-150 shadow-xs",
      className
    )}
  >
    {children}
  </div>
);

export const Badge = ({
  children,
  tone = "slate",
  className,
}: {
  children: ReactNode;
  tone?: "slate" | "indigo" | "green" | "amber" | "red" | "blue";
  className?: string;
}) => {
  const tones = {
    slate: "border-hairline text-secondary bg-surface",
    indigo: "border-[#0A84FF]/30 text-[#0A84FF] bg-[#0A84FF]/10",
    blue: "border-[#0A84FF]/30 text-[#0A84FF] bg-[#0A84FF]/10",
    green: "border-emerald-500/30 text-emerald-500 bg-emerald-500/10",
    amber: "border-amber-500/30 text-amber-500 bg-amber-500/10",
    red: "border-[#E5484D]/30 text-[#E5484D] bg-[#E5484D]/10",
  }[tone];

  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        tones,
        className
      )}
    >
      {children}
    </span>
  );
};

export function SigBadge({ name, className }: { name: string; className?: string }) {
  const short = name.replace("Special Interest Group", "").trim();
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-2.5 py-0.5 text-xs font-semibold text-secondary",
        className
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-[#0A84FF]" />
      {short}
    </span>
  );
}

export const statusTone = (s: string): "slate" | "blue" | "amber" | "green" =>
  ({ TODO: "slate", IN_PROGRESS: "blue", SUBMITTED: "amber", DONE: "green" }[s] as any ?? "slate");

export const priorityTone = (p: string): "slate" | "blue" | "red" =>
  ({ LOW: "slate", MEDIUM: "blue", HIGH: "red" }[p] as any ?? "slate");

export function Progress({ value, showPercent }: { value: number; showPercent?: boolean }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="w-full">
      {showPercent && (
        <div className="mb-1 flex justify-end text-xs font-medium text-secondary">
          <span>{clamped}%</span>
        </div>
      )}
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-raised"
        role="progressbar"
        aria-valuenow={clamped}
      >
        <div
          className="h-full bg-[#0A84FF] transition-all duration-300 rounded-full"
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded-xl bg-raised", className)} />;
}

export function SkeletonCard() {
  return (
    <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-3">
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-4 w-12" />
      </div>
      <Skeleton className="h-3 w-1/2" />
      <Skeleton className="h-2 w-full" />
    </div>
  );
}

export function Loading() {
  return (
    <div className="space-y-4 py-8">
      <div className="flex items-center gap-2 text-sm font-medium text-secondary">
        <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#0A84FF] animate-pulse" />
        <span>Loading...</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    </div>
  );
}

export function Empty({
  title = "Queue empty",
  children,
  icon: Icon = FolderOpen,
  action,
}: {
  title?: string;
  children?: ReactNode;
  icon?: any;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-hairline bg-surface/40 p-8 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-raised text-secondary mb-3">
        <Icon size={22} className="opacity-80" />
      </div>
      <p className="text-sm font-semibold text-bone">{title}</p>
      {children && (
        <p className="mt-1 text-xs text-secondary max-w-sm leading-relaxed">{children}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorNote({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-[#E5484D]/30 bg-[#E5484D]/10 p-4 text-sm text-[#E5484D]">
      <span className="font-bold select-none">[!]</span>
      <div className="flex-1 font-medium">{message}</div>
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 transition backdrop-blur-xs"
      onMouseDown={onClose}
    >
      <div
        className={cx(
          "my-8 w-full rounded-2xl border border-hairline bg-surface text-bone shadow-xl transition",
          wide ? "max-w-3xl" : "max-w-lg"
        )}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5 bg-raised/50 rounded-t-2xl">
          <h2 className="text-sm font-bold text-bone">
            {title}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex items-center justify-center rounded-lg p-1 text-secondary hover:text-bone hover:bg-surface cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmModal({
  isOpen,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  onConfirm,
  onClose,
}: {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  if (!isOpen) return null;
  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-4">
        <p className="font-sans text-sm text-secondary leading-relaxed">{description}</p>
        <div className="flex justify-end gap-2 pt-3 border-t border-hairline">
          <Button variant="ghost" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function PromptModal({
  isOpen,
  title,
  description,
  label = "Note or reason",
  placeholder = "",
  confirmLabel = "Submit",
  cancelLabel = "Cancel",
  onSubmit,
  onClose,
}: {
  isOpen: boolean;
  title: string;
  description?: string;
  label?: string;
  placeholder?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onSubmit: (val: string) => void;
  onClose: () => void;
}) {
  const [val, setVal] = useState("");
  if (!isOpen) return null;
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit(val);
    onClose();
  };
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {description && <p className="font-sans text-sm text-secondary leading-relaxed">{description}</p>}
        <Field label={label}>
          <Input
            autoFocus
            value={val}
            placeholder={placeholder}
            onChange={(e) => setVal(e.target.value)}
          />
        </Field>
        <div className="flex justify-end gap-2 pt-3 border-t border-hairline">
          <Button type="button" variant="ghost" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button type="submit">{confirmLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: T; label: string; badge?: number }[];
  value: T;
  onChange: (t: T) => void;
}) {
  return (
    <div className="mb-5 flex flex-wrap border-b border-hairline gap-1">
      {tabs.map((t) => {
        const active = value === t.id;
        return (
          <button
            key={t.id}
            onClick={() => onChange(t.id)}
            className={cx(
              "-mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition duration-150 cursor-pointer",
              active
                ? "border-[#0A84FF] text-[#0A84FF]"
                : "border-transparent text-secondary hover:text-bone hover:border-hairline"
            )}
          >
            <span>{t.label}</span>
            {!!t.badge && (
              <span className="rounded-full bg-raised px-2 py-0.5 text-xs text-secondary">
                {t.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
