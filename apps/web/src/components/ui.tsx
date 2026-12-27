import { Icon } from './icons';
import { forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

/**
 * Small shadcn-style primitives (Tailwind only, no component library), styled as frosted glass:
 * see the glass / glass-strong / glass-subtle utilities in index.css.
 */

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-gradient-to-b from-brand-600 to-brand-700 text-white shadow-lg shadow-brand-700/25 ring-1 ring-inset ring-white/20 hover:from-brand-500 hover:to-brand-700 disabled:opacity-50',
  secondary: 'glass-subtle text-slate-800 hover:bg-white/70 dark:text-slate-100 dark:hover:bg-white/10',
  danger: 'bg-gradient-to-b from-red-500 to-red-600 text-white shadow-lg shadow-red-600/25 ring-1 ring-inset ring-white/20 hover:from-red-500 hover:to-red-700 disabled:opacity-50',
  ghost: 'text-slate-700 hover:bg-white/50 dark:text-slate-300 dark:hover:bg-white/10',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md';
  loading?: boolean;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = 'primary', size = 'md', loading, disabled, className, children, type = 'button', ...rest }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl font-medium transition duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100',
        size === 'sm' ? 'h-9 px-3 text-sm' : 'h-11 px-4 text-sm',
        VARIANTS[variant], className,
      )}
      {...rest}
    >
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  );
});

const inputBase = 'rounded-xl border border-slate-300/80 bg-white/60 px-3 text-sm text-slate-900 shadow-inner shadow-slate-900/5 backdrop-blur-sm transition placeholder:text-slate-500 focus:border-brand-500 focus:bg-white/80 focus:outline-none focus:ring-4 focus:ring-brand-500/20 disabled:opacity-60 aria-[invalid=true]:border-red-500 dark:border-white/10 dark:bg-slate-900/50 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:bg-slate-900/70';

/** Full width unless the caller sets its own width (two w-* classes would conflict). */
const width = (className?: string) => (/(^|\s)w-/.test(className ?? '') ? '' : 'w-full');

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(inputBase, width(className), 'h-11', className)} {...rest} />;
});
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn(inputBase, width(className), 'py-2', className)} {...rest} />;
});
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return <select ref={ref} className={cn(inputBase, width(className), 'h-11 cursor-pointer', className)} {...rest}>{children}</select>;
});

export function Field({ label, htmlFor, error, hint, children }: { label: string; htmlFor?: string; error?: string | undefined; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-700 dark:text-slate-300">{label}</label>
      {children}
      {error ? <p className="text-sm text-red-700 dark:text-red-400" role="alert">{error}</p> : hint ? <p className="text-xs text-slate-600 dark:text-slate-400">{hint}</p> : null}
    </div>
  );
}

export function Card({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('glass rounded-2xl', className)}>
      {(title || actions) && (
        <header className="border-glass flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5">
          <h2 className="text-base font-semibold">{title}</h2>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

const TONES = {
  green: 'bg-emerald-100/70 text-emerald-800 ring-emerald-600/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25',
  amber: 'bg-amber-100/70 text-amber-800 ring-amber-600/25 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25',
  red: 'bg-red-100/70 text-red-800 ring-red-600/25 dark:bg-red-500/15 dark:text-red-300 dark:ring-red-400/25',
  blue: 'bg-sky-100/70 text-sky-800 ring-sky-600/25 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/25',
  slate: 'bg-white/60 text-slate-700 ring-slate-500/20 dark:bg-white/10 dark:text-slate-300 dark:ring-white/15',
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ tone = 'slate', children, dot }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset backdrop-blur-sm', TONES[tone])}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

const ALERT = {
  info: 'border-sky-300/60 bg-sky-50/70 text-sky-900 dark:border-sky-400/20 dark:bg-sky-500/10 dark:text-sky-200',
  warn: 'border-amber-300/60 bg-amber-50/70 text-amber-900 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200',
  error: 'border-red-300/60 bg-red-50/70 text-red-900 dark:border-red-400/20 dark:bg-red-500/10 dark:text-red-200',
  success: 'border-emerald-300/60 bg-emerald-50/70 text-emerald-900 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-200',
};
export function Alert({ kind = 'info', title, children }: { kind?: keyof typeof ALERT; title?: ReactNode; children?: ReactNode }) {
  return (
    <div className={cn('rounded-xl border px-4 py-3 text-sm shadow-sm backdrop-blur-md', ALERT[kind])} role={kind === 'error' ? 'alert' : 'status'}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cn('animate-spin', className ?? 'h-5 w-5')} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity=".25" strokeWidth="4" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <div className="flex items-center gap-3 py-10 text-sm text-slate-600 dark:text-slate-400" role="status"><Spinner className="h-5 w-5 text-brand-600 dark:text-brand-400" /> {label}</div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-400/50 bg-white/25 px-6 py-10 text-center dark:border-white/15 dark:bg-white/5">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-2 text-sm text-slate-600 dark:text-slate-400">{children}</div>}
    </div>
  );
}

/** Accessible modal using the native <dialog> element (focus trap, Esc to close). */
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      className={cn('glass-strong m-auto w-[calc(100%-2rem)] rounded-2xl p-0 text-slate-900 dark:text-slate-100', wide ? 'max-w-3xl' : 'max-w-lg')}
    >
      {open && (
        <div>
          <header className="border-glass flex items-center justify-between border-b px-5 py-3.5">
            <h2 className="text-base font-semibold">{title}</h2>
            <button type="button" onClick={onClose} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-600 transition hover:bg-white/60 dark:text-slate-300 dark:hover:bg-white/10" aria-label="Close"><Icon name="close" /></button>
          </header>
          <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
          {footer && <footer className="border-glass flex justify-end gap-2 border-t px-5 py-3.5">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); });
      }}
    >
      <Icon name={done ? 'check' : 'copy'} />
      {done ? 'Copied' : label}
    </Button>
  );
}

export function CodeBlock({ code }: { code: string }) {
  return (
    <div className="group relative">
      <pre className="overflow-x-auto rounded-xl border border-white/10 bg-slate-950/80 px-4 py-3 pr-24 font-mono text-xs leading-relaxed text-slate-100 shadow-inner backdrop-blur">{code}</pre>
      <div className="absolute right-1 top-1 opacity-70 group-hover:opacity-100 [&_button]:text-slate-200 [&_button:hover]:bg-white/10"><CopyButton text={code} /></div>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-slate-600 dark:text-slate-400">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-glass border-b text-xs uppercase tracking-wide text-slate-600 dark:text-slate-400">
          <tr>{head.map((h, i) => <th key={i} scope="col" className="px-3 py-2.5 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-glass">{children}</tbody>
      </table>
    </div>
  );
}
export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => <td className={cn('px-3 py-2.5 align-top', className)}>{children}</td>;

/** A search box with an icon and a clear button. */
export function SearchInput({ value, onChange, placeholder = 'Search…', label = 'Search', className }: { value: string; onChange: (v: string) => void; placeholder?: string; label?: string; className?: string }) {
  return (
    <div className={cn('relative', className)}>
      <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
      <Input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} className="w-full pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden" />
      {value && (
        <button type="button" onClick={() => onChange('')} aria-label="Clear search" className="absolute right-1.5 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-white/60 dark:hover:bg-white/10">
          <Icon name="close" className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

/** A row of pill buttons to pick one filter value. */
export function FilterPills<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="glass-subtle flex flex-wrap gap-1 rounded-xl p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn('inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm transition',
            value === o.value ? 'bg-white/90 font-medium text-slate-900 shadow-sm dark:bg-white/15 dark:text-white' : 'text-slate-600 hover:bg-white/50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white')}
        >
          {o.label}
          {o.count !== undefined && <span className="tabular-nums text-xs opacity-70">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Small glass tile with a label and a big number. */
export function StatTile({ label, value, tone, icon }: { label: string; value: ReactNode; tone?: 'red' | 'amber' | 'blue' | 'green'; icon?: ReactNode }) {
  const accent = { red: 'text-red-600 dark:text-red-400', amber: 'text-amber-600 dark:text-amber-400', blue: 'text-sky-600 dark:text-sky-400', green: 'text-emerald-600 dark:text-emerald-400' };
  return (
    <div className="glass rounded-2xl px-4 py-3.5">
      <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-slate-600 dark:text-slate-400">{label}{icon}</div>
      <div className={cn('mt-1 text-2xl font-semibold tabular-nums', tone && accent[tone])}>{value}</div>
    </div>
  );
}
