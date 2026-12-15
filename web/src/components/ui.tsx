import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, X } from 'lucide-react';

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

/* ------------------------------------------------------------------ */
/* Toasts                                                              */
/* ------------------------------------------------------------------ */

type ToastKind = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

const ToastContext = createContext<(message: string, kind?: ToastKind) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const push = useCallback((message: string, kind: ToastKind = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((items) => [...items, { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((items) => items.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[100] flex flex-col items-center gap-2 px-4 sm:bottom-auto sm:right-5 sm:top-5 sm:items-end sm:px-0">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={cx(
              'pointer-events-auto flex max-w-sm items-start gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-lift animate-fade-up',
              toast.kind === 'success' && 'border-[#cfe8d6] bg-[#f3fbf5] text-[#1c5b34]',
              toast.kind === 'error' && 'border-[#efcfcf] bg-[#fdf5f5] text-[#8c2f2f]',
              toast.kind === 'info' && 'border-line bg-white text-ink'
            )}
          >
            {toast.kind === 'success' && <CheckCircle2 size={17} className="mt-0.5 shrink-0" />}
            {toast.kind === 'error' && <AlertCircle size={17} className="mt-0.5 shrink-0" />}
            {toast.kind === 'info' && <Info size={17} className="mt-0.5 shrink-0" />}
            <span className="leading-snug">{toast.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

/* ------------------------------------------------------------------ */
/* Buttons                                                             */
/* ------------------------------------------------------------------ */

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'whatsapp' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-55',
        size === 'sm' && 'px-3 py-1.5 text-[13px]',
        size === 'md' && 'px-4 py-2.5 text-sm',
        size === 'lg' && 'px-5 py-3 text-[15px]',
        variant === 'primary' && 'bg-ink text-canvas hover:bg-[#2b2b28] active:scale-[0.99]',
        variant === 'dark' && 'bg-wa text-canvas hover:bg-[#16232b] active:scale-[0.99]',
        variant === 'whatsapp' &&
          'bg-brand text-[#062b16] shadow-[0_8px_22px_-10px_rgba(18,140,74,0.9)] hover:bg-[#4ade80] active:scale-[0.99]',
        variant === 'secondary' && 'border border-line bg-white text-ink hover:border-[#cfc6bb] hover:bg-paper',
        variant === 'ghost' && 'text-ink-soft hover:bg-paper hover:text-ink',
        variant === 'danger' && 'bg-danger text-white hover:bg-[#ad3838]',
        className
      )}
    >
      {loading ? <Loader2 size={16} className="animate-spin" /> : icon}
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Form fields                                                         */
/* ------------------------------------------------------------------ */

const fieldBase =
  'w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-[#9a968d] shadow-[0_1px_1px_rgba(20,20,19,0.03)] transition focus:border-brand-dark focus:outline-none focus:ring-2 focus:ring-brand/30 disabled:bg-paper disabled:text-muted';

export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label?: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cx('block', className)}>
      {label && <span className="mb-1.5 block text-[13px] font-medium text-ink-soft">{label}</span>}
      {children}
      {hint && !error && <span className="mt-1.5 block text-xs leading-relaxed text-muted">{hint}</span>}
      {error && <span className="mt-1.5 block text-xs text-danger">{error}</span>}
    </label>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} className={cx(fieldBase, className)} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={cx(fieldBase, 'min-h-[96px] resize-y leading-relaxed', className)} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={cx(fieldBase, 'appearance-none bg-[length:16px] pr-9', className)}>
      {children}
    </select>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <div className="text-sm font-medium text-ink">{label}</div>
        {description && <div className="mt-0.5 text-xs leading-relaxed text-muted">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2',
          checked ? 'bg-brand-dark' : 'bg-[#d8d2c8]',
          disabled && 'cursor-not-allowed opacity-60'
        )}
      >
        <span
          className={cx(
            'inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-[23px]' : 'translate-x-[3px]'
          )}
          style={{ width: 18, height: 18 }}
        />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Surfaces                                                            */
/* ------------------------------------------------------------------ */

export function Card({
  children,
  className,
  padding = 'md',
}: {
  children: ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}) {
  return (
    <div
      className={cx(
        'rounded-2xl border border-line bg-white shadow-soft',
        padding === 'sm' && 'p-4',
        padding === 'md' && 'p-5 sm:p-6',
        padding === 'lg' && 'p-6 sm:p-8',
        className
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-3xl font-medium tracking-[-0.02em] text-ink sm:text-[34px]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'green' | 'amber' | 'red' | 'blue' | 'ink';
  className?: string;
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide',
        tone === 'neutral' && 'bg-paper text-ink-soft',
        tone === 'green' && 'bg-brand-soft text-brand-dark',
        tone === 'amber' && 'bg-[#fbf3dd] text-[#7a5b08]',
        tone === 'red' && 'bg-[#fbeaea] text-[#9a2f2f]',
        tone === 'blue' && 'bg-[#e8f0f9] text-[#2f5f97]',
        tone === 'ink' && 'bg-ink text-canvas',
        className
      )}
    >
      {children}
    </span>
  );
}

export function statusTone(status: string): 'green' | 'amber' | 'red' | 'blue' | 'neutral' {
  switch (status) {
    case 'WORKING':
      return 'green';
    case 'SCAN_QR_CODE':
      return 'amber';
    case 'STARTING':
      return 'blue';
    case 'FAILED':
      return 'red';
    default:
      return 'neutral';
  }
}

export function statusLabel(status: string): string {
  switch (status) {
    case 'WORKING':
      return 'Connected';
    case 'SCAN_QR_CODE':
      return 'Scan QR code';
    case 'STARTING':
      return 'Starting…';
    case 'STOPPED':
      return 'Disconnected';
    case 'FAILED':
      return 'Session failed';
    default:
      return status || 'Unknown';
  }
}

export function StatusPill({ status, className }: { status: string; className?: string }) {
  const tone = statusTone(status);
  return (
    <Badge tone={tone} className={className}>
      <span
        className={cx(
          'inline-block h-1.5 w-1.5 rounded-full',
          tone === 'green' && 'bg-brand-dark',
          tone === 'amber' && 'bg-warning',
          tone === 'red' && 'bg-danger',
          tone === 'blue' && 'bg-[#2f5f97]',
          tone === 'neutral' && 'bg-[#8e8b82]'
        )}
      />
      {statusLabel(status)}
    </Badge>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('animate-spin text-muted', className)} size={20} />;
}

export function PageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 text-sm text-muted">
      <Spinner className="text-brand-dark" />
      {label}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#d8d0c5] bg-[#fbf9f5] px-6 py-12 text-center">
      {icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-white text-ink-soft shadow-soft">
          {icon}
        </div>
      )}
      <h3 className="font-display text-lg font-medium text-ink">{title}</h3>
      {description && <p className="mt-1 max-w-md text-sm leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[rgba(11,20,26,0.55)] p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div
        className="absolute inset-0"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx(
          'relative z-10 max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-line bg-canvas shadow-lift animate-fade-up thin-scroll sm:rounded-2xl',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'
        )}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-canvas/95 px-5 py-4 backdrop-blur sm:px-6">
          <div>
            <h2 className="font-display text-xl font-medium text-ink">{title}</h2>
            {description && <p className="mt-0.5 text-xs leading-relaxed text-muted">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-muted transition hover:bg-paper hover:text-ink"
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-5 sm:p-6">{children}</div>
      </div>
    </div>
  );
}

export function Alert({
  tone = 'error',
  children,
  className,
}: {
  tone?: 'error' | 'info' | 'success' | 'warning';
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        'flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm leading-relaxed',
        tone === 'error' && 'border-[#efcfcf] bg-[#fdf5f5] text-[#8c2f2f]',
        tone === 'info' && 'border-line bg-paper text-ink-soft',
        tone === 'success' && 'border-[#cfe8d6] bg-[#f3fbf5] text-[#1c5b34]',
        tone === 'warning' && 'border-[#f0e0b5] bg-[#fdf8ea] text-[#7a5b08]',
        className
      )}
    >
      {tone === 'error' && <AlertCircle size={17} className="mt-0.5 shrink-0" />}
      {tone === 'info' && <Info size={17} className="mt-0.5 shrink-0" />}
      {tone === 'success' && <CheckCircle2 size={17} className="mt-0.5 shrink-0" />}
      {tone === 'warning' && <AlertCircle size={17} className="mt-0.5 shrink-0" />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
