import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../lib/cn';
import { Icon, type IconName } from './icons';

/**
 * Dropdown menu (WAI-ARIA menu button pattern): the trigger has aria-haspopup/aria-expanded,
 * arrow keys move between items, Escape or Tab closes and Escape returns focus to the trigger,
 * a click outside closes. It renders next to its trigger (z-dropdown) and opens upward when there
 * is no room below. The panel is portalled to <body> with fixed positioning, so a scrolling table or
 * a blurred top bar can never clip it; it closes on scroll and resize.
 */
export interface MenuItem {
  label: string;
  icon?: IconName;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** For radio-style menus (theme picker). */
  checked?: boolean;
}

export function Menu({ trigger, items, label, align = 'end', header, triggerClassName }: {
  trigger: ReactNode; items: (MenuItem | 'separator')[]; label: string; align?: 'start' | 'end'; header?: ReactNode; triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({});
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const radio = items.some((i) => i !== 'separator' && i.checked !== undefined);

  const focusItem = (dir: 1 | -1 | 'first' | 'last') => {
    const els = [...(list.current?.querySelectorAll<HTMLButtonElement>('[role^=menuitem]:not([disabled])') ?? [])];
    if (els.length === 0) return;
    const i = els.indexOf(document.activeElement as HTMLButtonElement);
    const next = dir === 'first' ? 0 : dir === 'last' ? els.length - 1 : (i + dir + els.length) % els.length;
    els[next]!.focus();
  };

  useEffect(() => {
    if (!open) return;
    const r = button.current!.getBoundingClientRect();
    // Finger-sized items make the menu taller, and phones have a tab bar at the bottom.
    const need = window.matchMedia('(width < 48rem), (pointer: coarse)').matches ? 330 : 260;
    const up = window.innerHeight - r.bottom < need && r.top > need;
    setPos({
      ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
      ...(align === 'end' ? { right: Math.max(8, window.innerWidth - r.right) } : { left: Math.max(8, r.left) }),
    });
    requestAnimationFrame(() => focusItem('first'));
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!root.current?.contains(t) && !list.current?.contains(t)) setOpen(false);
    };
    const onMove = () => setOpen(false);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open, align]);

  const close = (refocus: boolean) => { setOpen(false); if (refocus) button.current?.focus(); };

  return (
    <div ref={root} className="relative inline-flex">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        title={label}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); } }}
        className={cn('inline-flex cursor-pointer items-center justify-center transition-colors', triggerClassName)}
      >
        {trigger}
      </button>
      {open && createPortal(
        <div
          ref={list}
          style={pos}
          id={id}
          role="menu"
          aria-label={label}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); focusItem(1); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); focusItem(-1); }
            else if (e.key === 'Home') { e.preventDefault(); focusItem('first'); }
            else if (e.key === 'End') { e.preventDefault(); focusItem('last'); }
            else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
            else if (e.key === 'Tab') close(false);
          }}
          className={cn(
            'glass-popover animate-pop-in z-dropdown fixed min-w-52 max-w-[calc(100vw-16px)] rounded-xl p-1.5 text-sm text-fg',
          )}
        >
          {header && <div className="border-b border-line px-2.5 pb-2 pt-1.5 mb-1">{header}</div>}
          {items.map((item, i) => item === 'separator' ? <div key={i} role="separator" className="my-1 h-px bg-line" /> : (
            <button
              key={item.label}
              type="button"
              role={radio ? 'menuitemradio' : 'menuitem'}
              aria-checked={radio ? !!item.checked : undefined}
              disabled={item.disabled}
              tabIndex={-1}
              onClick={() => { close(true); item.onSelect(); }}
              className={cn(
                'flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 touch:h-11 touch:gap-3 touch:text-[15px] text-left outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                item.danger ? 'text-danger-text hover:bg-danger-soft focus-visible:bg-danger-soft' : 'text-fg hover:bg-hover-strong focus-visible:bg-hover-strong',
              )}
            >
              {item.icon && <Icon name={item.icon} className={cn('h-4 w-4 shrink-0', !item.danger && 'text-muted')} />}
              <span className="flex-1 truncate">{item.label}</span>
              {item.checked && <Icon name="check" className="h-3.5 w-3.5 shrink-0 text-accent-text" />}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}
