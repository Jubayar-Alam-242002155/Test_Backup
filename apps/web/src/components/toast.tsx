import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Icon, type IconName } from './icons';

/**
 * Toast notifications for feedback that outlives the control that caused it
 * ("Job deleted", "Backup queued", a failed background action).
 *
 * The region is a manual popover, so it renders in the browser's top layer: above sticky bars and
 * above an open modal (re-shown on every new toast so it stays on top). Browsers without the
 * Popover API get a fixed, high z-index region instead.
 */
type Tone = 'success' | 'error' | 'info';
interface Toast { id: number; tone: Tone; message: ReactNode }
interface ToastApi { success: (m: ReactNode) => void; error: (m: ReactNode) => void; info: (m: ReactNode) => void }

const ToastContext = createContext<ToastApi | null>(null);

const TONE: Record<Tone, { icon: IconName; className: string }> = {
  success: { icon: 'checkCircle', className: 'text-success' },
  error: { icon: 'xCircle', className: 'text-danger' },
  info: { icon: 'info', className: 'text-info' },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const region = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback((tone: Tone, message: ReactNode) => {
    const id = nextId.current++;
    setToasts((t) => [...t.slice(-3), { id, tone, message }]);
    setTimeout(() => dismiss(id), tone === 'error' ? 8000 : 4500);
  }, [dismiss]);

  // Keep the region in the top layer while it has toasts; re-show to move it above a newer modal.
  useEffect(() => {
    const el = region.current;
    if (!el || typeof el.showPopover !== 'function') return;
    try {
      if (el.matches(':popover-open')) el.hidePopover();
      if (toasts.length > 0) el.showPopover();
    } catch { /* not supported: the fixed fallback styles apply */ }
  }, [toasts]);

  const api = useMemo<ToastApi>(() => ({
    success: (m) => push('success', m),
    error: (m) => push('error', m),
    info: (m) => push('info', m),
  }), [push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        ref={region}
        popover="manual"
        aria-live="polite"
        aria-relevant="additions"
        className="z-toast pointer-events-none fixed inset-x-0 bottom-0 top-auto m-0 flex w-full max-w-none flex-col items-center gap-2 overflow-visible border-0 bg-transparent p-4 max-md:pb-[calc(var(--tabbar)+0.75rem)] sm:inset-x-auto sm:right-0 sm:left-auto sm:w-[380px] sm:items-end sm:p-6"
      >
        {toasts.map((t) => (
          <div key={t.id} role={t.tone === 'error' ? 'alert' : 'status'}
            className="animate-toast-in pointer-events-auto flex w-full items-start gap-3 glass-popover rounded-xl px-3.5 py-3 text-sm font-medium text-fg">
            <Icon name={TONE[t.tone].icon} className={cn('mt-px h-4 w-4 shrink-0', TONE[t.tone].className)} />
            <div className="min-w-0 flex-1 break-words">{t.message}</div>
            <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss notification"
              className="tap -m-1 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg">
              <Icon name="close" className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
