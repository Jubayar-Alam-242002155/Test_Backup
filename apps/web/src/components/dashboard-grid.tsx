import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Button } from './ui';
import { Icon } from './icons';

/**
 * A dashboard whose panels can be dragged anywhere, like snapping windows on a desktop.
 *
 * The layout is a list of rows; each row holds 1-3 panels that share its width by weight (a chart
 * takes more room than a list). Rows are flex lines that wrap, so on a narrow window (a browser on
 * half the screen, a phone) panels stack by themselves. While dragging, a snap preview shows where
 * the panel will land: the left/right half of another panel (share its row) or a line between rows
 * (a row of its own). Panels glide to their new places (FLIP with the Web Animations API). The
 * grab handle also works with the keyboard. The layout is saved in this browser.
 */

export interface Widget {
  id: string;
  title: string;
  /** Share of the row's width next to other panels (1 = narrow list, 2 = chart, 4 = full width). */
  weight: number;
  /** Below this width (px) the panel wraps onto its own line. */
  minWidth: number;
  node: ReactNode;
}

export type DashboardLayout = string[][];

const MAX_PER_ROW = 3;
const ROW_GAP = 20; // px, matches mb-5 / gap-x-5
const HEADER_DRAG_PX = 56; // mouse drags may start anywhere in a panel's top strip (its title)

type Target =
  | { kind: 'split'; anchor: string; side: 'before' | 'after' }
  | { kind: 'row'; anchor: string | null; side: 'above' | 'below' };

interface Box { left: number; top: number; width: number; height: number }
type Preview = { kind: 'area' | 'line'; box: Box } | null;

/* ---------------------------------------------------------------- layout model */

function sanitize(saved: unknown, ids: string[], fallback: DashboardLayout): DashboardLayout {
  if (!Array.isArray(saved)) return fallback;
  const seen = new Set<string>();
  const rows: DashboardLayout = [];
  for (const row of saved) {
    if (!Array.isArray(row)) continue;
    const r = row.filter((x): x is string => typeof x === 'string' && ids.includes(x) && !seen.has(x)).slice(0, MAX_PER_ROW);
    r.forEach((x) => seen.add(x));
    if (r.length) rows.push(r);
  }
  for (const id of ids) if (!seen.has(id)) rows.push([id]); // panels added in a later version
  return rows.length ? rows : fallback;
}

function move(layout: DashboardLayout, id: string, t: Target): DashboardLayout {
  const rows = layout.map((r) => r.filter((x) => x !== id)).filter((r) => r.length > 0);
  if (t.kind === 'row' && t.anchor === null) return [...rows, [id]];
  const ri = rows.findIndex((r) => r.includes(t.anchor!));
  if (ri < 0) return layout;
  if (t.kind === 'split') {
    if (rows[ri]!.length >= MAX_PER_ROW) return layout;
    const ci = rows[ri]!.indexOf(t.anchor) + (t.side === 'after' ? 1 : 0);
    rows[ri] = [...rows[ri]!.slice(0, ci), id, ...rows[ri]!.slice(ci)];
    return rows;
  }
  rows.splice(t.side === 'above' ? ri : ri + 1, 0, [id]);
  return rows;
}

const same = (a: DashboardLayout, b: DashboardLayout) => JSON.stringify(a) === JSON.stringify(b);

function useSavedLayout(storageKey: string, ids: string[], defaults: DashboardLayout) {
  const [layout, setLayout] = useState<DashboardLayout>(() => {
    try { return sanitize(JSON.parse(localStorage.getItem(storageKey) ?? 'null'), ids, defaults); } catch { return defaults; }
  });
  const save = useCallback((next: DashboardLayout) => {
    setLayout(next);
    try {
      if (same(next, defaults)) localStorage.removeItem(storageKey); else localStorage.setItem(storageKey, JSON.stringify(next));
    } catch { /* storage full or blocked: the layout still applies until reload */ }
  }, [storageKey, defaults]);
  return [layout, save] as const;
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ component */

export function DashboardGrid({ widgets, defaultLayout, storageKey }: { widgets: Widget[]; defaultLayout: DashboardLayout; storageKey: string }) {
  const byId = new Map(widgets.map((w) => [w.id, w]));
  const [layout, setLayout] = useSavedLayout(storageKey, widgets.map((w) => w.id), defaultLayout);
  const container = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<string, HTMLDivElement>());
  const [dragging, setDragging] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview>(null);
  const [announcement, setAnnouncement] = useState('');
  const flip = useRef<{ rects: Map<string, DOMRect>; lifted: string | null } | null>(null);
  const [flipTick, setFlipTick] = useState(0);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  /** Remember where every panel is on screen, then change the layout: the effect below animates the difference. */
  const commit = useCallback((next: DashboardLayout, lifted: string | null) => {
    const rects = new Map<string, DOMRect>();
    for (const [id, el] of els.current) rects.set(id, el.getBoundingClientRect());
    flip.current = { rects, lifted };
    if (!same(next, layoutRef.current)) setLayout(next);
    setFlipTick((t) => t + 1);
  }, [setLayout]);

  useLayoutEffect(() => {
    const f = flip.current;
    flip.current = null;
    if (!f) return;
    if (f.lifted) els.current.get(f.lifted)?.style.removeProperty('transform');
    if (reducedMotion()) return;
    for (const [id, el] of els.current) {
      const before = f.rects.get(id);
      if (!before) continue;
      const after = el.getBoundingClientRect();
      const dx = before.left - after.left;
      const dy = before.top - after.top;
      const lifted = id === f.lifted;
      if (!lifted && Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      const resized = Math.abs(before.width - after.width) > 2;
      el.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)${lifted ? ' scale(1.02)' : ''}`, opacity: resized && !lifted ? 0.6 : 1 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: lifted ? 420 : 380, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    }
  }, [flipTick]);

  /* ----------------------------------------------------------- hit testing */

  const targetAt = useCallback((x: number, y: number, id: string): Target | null => {
    const rows = layoutRef.current
      .map((r) => r.filter((w) => w !== id))
      .filter((r) => r.length > 0)
      .map((r) => {
        const rects = r.map((w) => ({ id: w, rect: els.current.get(w)!.getBoundingClientRect() }));
        const top = Math.min(...rects.map((q) => q.rect.top));
        const bottom = Math.max(...rects.map((q) => q.rect.bottom));
        return { ids: r, rects, top, bottom };
      });
    if (rows.length === 0) return null;
    for (const row of rows) {
      if (y < row.top - ROW_GAP / 2) return { kind: 'row', anchor: row.ids[0]!, side: 'above' };
      if (y > row.bottom + ROW_GAP / 2) continue;
      // Within this row: the nearest panel horizontally decides.
      const near = row.rects.reduce((best, q) => {
        const d = x < q.rect.left ? q.rect.left - x : x > q.rect.right ? x - q.rect.right : 0;
        return d < best.d ? { q, d } : best;
      }, { q: row.rects[0]!, d: Infinity }).q;
      const r = near.rect;
      const room = row.ids.length < MAX_PER_ROW;
      const rel = (x - r.left) / r.width;
      if (room && rel < 0.3) return { kind: 'split', anchor: near.id, side: 'before' };
      if (room && rel > 0.7) return { kind: 'split', anchor: near.id, side: 'after' };
      const mid = r.top + Math.min(r.height, 400) / 2;
      return { kind: 'row', anchor: row.ids[0]!, side: y < mid ? 'above' : 'below' };
    }
    return { kind: 'row', anchor: null, side: 'below' };
  }, []);

  const previewFor = useCallback((t: Target | null, id: string): Preview => {
    const c = container.current;
    if (!t || !c || same(move(layoutRef.current, id, t), layoutRef.current)) return null;
    const cr = c.getBoundingClientRect();
    if (t.kind === 'split') {
      const r = els.current.get(t.anchor)!.getBoundingClientRect();
      const half = r.width / 2 - ROW_GAP / 4;
      return { kind: 'area', box: { left: (t.side === 'before' ? r.left : r.right - half) - cr.left, top: r.top - cr.top, width: half, height: Math.min(r.height, 520) } };
    }
    let lineY: number;
    if (t.anchor === null) {
      lineY = Math.max(...[...els.current.entries()].filter(([w]) => w !== id).map(([, el]) => el.getBoundingClientRect().bottom)) + ROW_GAP / 2 - 4;
    } else {
      const row = layoutRef.current.find((r) => r.includes(t.anchor!))!.filter((w) => w !== id);
      const rects = row.map((w) => els.current.get(w)!.getBoundingClientRect());
      lineY = t.side === 'above' ? Math.min(...rects.map((r) => r.top)) - ROW_GAP / 2 - 2 : Math.max(...rects.map((r) => r.bottom)) + ROW_GAP / 2 - 2;
    }
    return { kind: 'line', box: { left: 0, top: lineY - cr.top, width: cr.width, height: 4 } };
  }, []);

  /* ----------------------------------------------------------------- dragging */

  const drag = useRef<{ id: string; pointerId: number; x0: number; y0: number; scroll0: number; x: number; y: number; started: boolean; target: Target | null; raf: number } | null>(null);

  const endDrag = useCallback((drop: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    cancelAnimationFrame(d.raf);
    document.documentElement.classList.remove('dragging-panel');
    if (!d.started) return;
    setDragging(null);
    setPreview(null);
    const next = drop && d.target ? move(layoutRef.current, d.id, d.target) : layoutRef.current;
    commit(next, d.id);
    if (!same(next, layoutRef.current)) setAnnouncement(`${byId.get(d.id)?.title ?? 'Panel'} moved.`);
  }, [commit]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = useCallback(() => {
    const d = drag.current;
    if (!d?.started) return;
    const el = els.current.get(d.id);
    if (el) el.style.transform = `translate3d(${d.x - d.x0}px, ${d.y - d.y0 + window.scrollY - d.scroll0}px, 0) scale(1.02)`;
    d.target = targetAt(d.x, d.y, d.id);
    setPreview(previewFor(d.target, d.id));
  }, [targetAt, previewFor]);

  // Scroll the page while a panel is held near the top or bottom edge.
  const autoScroll = useCallback(() => {
    const d = drag.current;
    if (!d?.started) return;
    const edge = 72;
    const speed = d.y < edge ? -Math.ceil((edge - d.y) / 4) : d.y > window.innerHeight - edge ? Math.ceil((d.y - (window.innerHeight - edge)) / 4) : 0;
    if (speed) { window.scrollBy(0, speed); update(); }
    d.raf = requestAnimationFrame(autoScroll);
  }, [update]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = drag.current;
      if (!d || e.pointerId !== d.pointerId) return;
      d.x = e.clientX; d.y = e.clientY;
      if (!d.started) {
        if (Math.hypot(d.x - d.x0, d.y - d.y0) < 5) return;
        d.started = true;
        setDragging(d.id);
        document.documentElement.classList.add('dragging-panel');
        d.raf = requestAnimationFrame(autoScroll);
      }
      e.preventDefault();
      update();
    };
    const onUp = (e: PointerEvent) => { if (drag.current && e.pointerId === drag.current.pointerId) endDrag(e.type === 'pointerup'); };
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape' && drag.current?.started) endDrag(false); };
    const onScroll = () => update();
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll);
    };
  }, [update, endDrag, autoScroll]);

  const startDrag = (e: ReactPointerEvent, id: string, fromHandle: boolean) => {
    if (e.button !== 0 || drag.current) return;
    if (!fromHandle) {
      // Mouse only (touch should scroll the page), from the panel's title strip, never from a control.
      if (e.pointerType !== 'mouse') return;
      const t = e.target as Element;
      if (t.closest('a, button, input, select, textarea, label, summary, [role="tab"], [role="tablist"], [data-no-drag]')) return;
      const r = els.current.get(id)!.getBoundingClientRect();
      if (e.clientY - r.top > HEADER_DRAG_PX) return;
    }
    if (fromHandle) e.preventDefault();
    drag.current = { id, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, scroll0: window.scrollY, x: e.clientX, y: e.clientY, started: false, target: null, raf: 0 };
  };

  /* ----------------------------------------------------------------- keyboard */

  const onHandleKey = (e: KeyboardEvent, id: string) => {
    const rows = layoutRef.current;
    const ri = rows.findIndex((r) => r.includes(id));
    const ci = rows[ri]!.indexOf(id);
    let next: DashboardLayout | null = null;
    if (e.key === 'ArrowLeft' && ci > 0) next = move(rows, id, { kind: 'split', anchor: rows[ri]![ci - 1]!, side: 'before' });
    if (e.key === 'ArrowRight' && ci < rows[ri]!.length - 1) next = move(rows, id, { kind: 'split', anchor: rows[ri]![ci + 1]!, side: 'after' });
    if (e.key === 'ArrowUp') {
      if (rows[ri]!.length > 1) next = move(rows, id, { kind: 'row', anchor: rows[ri]![0]!, side: 'above' }); // own row, just above
      else if (ri > 0) next = rows[ri - 1]!.length < MAX_PER_ROW
        ? move(rows, id, { kind: 'split', anchor: rows[ri - 1]![rows[ri - 1]!.length - 1]!, side: 'after' }) // join the row above
        : move(rows, id, { kind: 'row', anchor: rows[ri - 1]![0]!, side: 'above' });
    }
    if (e.key === 'ArrowDown') {
      if (rows[ri]!.length > 1) next = move(rows, id, { kind: 'row', anchor: rows[ri]![0]!, side: 'below' });
      else if (ri < rows.length - 1) next = rows[ri + 1]!.length < MAX_PER_ROW
        ? move(rows, id, { kind: 'split', anchor: rows[ri + 1]![0]!, side: 'before' })
        : move(rows, id, { kind: 'row', anchor: rows[ri + 1]![0]!, side: 'below' });
    }
    if (!next) return;
    e.preventDefault();
    commit(next, null);
    const nr = next.findIndex((r) => r.includes(id));
    setAnnouncement(`${byId.get(id)?.title}: row ${nr + 1} of ${next.length}, position ${next[nr]!.indexOf(id) + 1} of ${next[nr]!.length}.`);
  };

  const customized = !same(layout, defaultLayout);

  return (
    <div>
      {customized && (
        <div className="-mt-2 mb-3 flex justify-end">
          <Button variant="ghost" size="sm" onClick={() => { commit(defaultLayout, null); setAnnouncement('Dashboard layout reset.'); }}>
            <Icon name="refresh" className="h-3.5 w-3.5" />Reset layout
          </Button>
        </div>
      )}
      <div ref={container} className="relative flex flex-wrap items-start gap-x-5">
        {/* One flat list of keyed panels (row breaks in between), so a panel that changes rows is moved, not remounted. */}
        {layout.flatMap((row, ri) => [
          ...(ri > 0 ? [<div key={`break-${ri}`} aria-hidden className="h-0 basis-full" />] : []),
          ...row.map((id) => {
            const w = byId.get(id);
            if (!w) return null;
            const lifted = dragging === id;
            const order = layout.slice(0, ri).reduce((n, r) => n + r.length, 0) + row.indexOf(id);
            return (
              <div
                key={id}
                ref={(el) => { if (el) els.current.set(id, el); else els.current.delete(id); }}
                data-widget={id}
                onPointerDown={(e) => startDrag(e, id, false)}
                className={cn('group/widget relative mb-5 min-w-0 rounded-card', lifted ? 'z-30 cursor-grabbing shadow-[0_28px_70px_-18px_rgb(0_0_0/0.45)] ring-1 ring-accent/40' : 'z-0')}
                style={{ flex: `${row.length === 1 ? 1 : w.weight} 1 ${w.minWidth}px`, willChange: lifted ? 'transform' : undefined, ['--stagger' as string]: order + 1 }}
              >
                <button
                  type="button"
                  data-drag-handle
                  aria-label={`Move ${w.title}. Drag, or use the arrow keys.`}
                  title="Drag to move"
                  onPointerDown={(e) => { e.stopPropagation(); startDrag(e, id, true); }}
                  onKeyDown={(e) => onHandleKey(e, id)}
                  className={cn('absolute left-1/2 top-0 z-10 flex h-5 w-14 max-md:hidden -translate-x-1/2 cursor-grab touch-none items-center justify-center rounded-b-lg transition-opacity duration-200',
                    'opacity-0 group-hover/widget:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-70', lifted && 'cursor-grabbing opacity-100')}
                >
                  <span className="h-1 w-8 rounded-full bg-line-strong transition-colors group-hover/widget:bg-subtle" />
                </button>
                {w.node}
              </div>
            );
          }),
        ])}
        {/* Snap preview: where the panel will land. */}
        <div aria-hidden
          className={cn('pointer-events-none absolute left-0 top-0 z-20 transition-[transform,width,height,opacity] duration-200 ease-out',
            preview?.kind === 'line' ? 'rounded-full bg-accent shadow-[0_0_0_4px_color-mix(in_srgb,var(--accent)_20%,transparent)]' : 'rounded-card border-2 border-dashed border-accent bg-accent-soft backdrop-blur-sm',
            preview ? 'opacity-100' : 'opacity-0')}
          style={preview ? { transform: `translate3d(${preview.box.left}px, ${preview.box.top}px, 0)`, width: preview.box.width, height: preview.box.height } : undefined}
        />
      </div>
      <p className="sr-only" aria-live="polite">{announcement}</p>
    </div>
  );
}
