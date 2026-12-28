import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { RunState, RunStats } from '@gitvault/contracts';
import { cn } from '../lib/cn';

/**
 * Small, dependency-free bar charts for run history. Plain HTML (flex columns), so they resize with
 * their card and inherit the theme tokens. Each column is a keyboard-focusable hit target with a
 * tooltip, and every chart carries a screen-reader table with the same numbers.
 */

export const OUTCOME_SERIES = [
  { key: 'ok', name: 'Succeeded', color: 'var(--chart-ok)', states: ['succeeded', 'succeeded_with_warnings'] as RunState[] },
  { key: 'other', name: 'Interrupted or cancelled', color: 'var(--chart-other)', states: ['interrupted', 'retrying', 'cancelled'] as RunState[] },
  { key: 'bad', name: 'Failed or needs attention', color: 'var(--chart-bad)', states: ['failed', 'needs_attention'] as RunState[] },
] as const;

export interface DayBucket { day: Date; label: string; long: string; ok: number; other: number; bad: number; commits: number; runs: number; durations: number[] }

/** Groups finished runs into the last `days` local calendar days (oldest first, today last). */
export function bucketByDay(recent: RunStats['recent'], days: number): DayBucket[] {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const buckets: DayBucket[] = Array.from({ length: days }, (_, i) => {
    const day = new Date(today); day.setDate(today.getDate() - (days - 1 - i));
    return {
      day,
      label: day.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
      long: day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }),
      ok: 0, other: 0, bad: 0, commits: 0, runs: 0, durations: [],
    };
  });
  const first = buckets[0]!.day.getTime();
  for (const r of recent) {
    const d = new Date(r.finishedAt); d.setHours(0, 0, 0, 0);
    const i = Math.round((d.getTime() - first) / 86_400_000);
    const b = buckets[i];
    if (!b) continue;
    const s = OUTCOME_SERIES.find((o) => o.states.includes(r.state));
    if (s) b[s.key] += 1;
    b.runs += 1;
    b.commits += r.commitsAdded ?? 0;
    if (r.durationMs != null) b.durations.push(r.durationMs);
  }
  return buckets;
}

/** A round axis maximum: 1, 2, 5, 10, 20, 50 … at or above `n`. */
function niceMax(n: number): number {
  if (n <= 4) return Math.max(n, 1) <= 2 ? 2 : 4;
  const p = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= n) return m * p;
  return 10 * p;
}

export interface Series { key: string; name: string; color: string }

/** Vertical bars, stacked when there are several series. One y axis, starting at zero. */
export function BarChart<T extends { label: string; long: string }>({ data, series, value, unit, height = 168, label, footer }: {
  data: T[]; series: readonly Series[]; value: (d: T, key: string) => number; unit: (n: number) => string; height?: number; label: string; footer?: ReactNode;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const tableId = useId();
  const plot = useRef<HTMLDivElement>(null);
  // Touch: tapping anywhere else hides the day's figures again.
  useEffect(() => {
    if (hover === null) return;
    const onDown = (e: PointerEvent) => { if (!plot.current?.contains(e.target as Node)) setHover(null); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [hover]);
  const totals = data.map((d) => series.reduce((sum, s) => sum + value(d, s.key), 0));
  const max = niceMax(Math.max(0, ...totals));
  const ticks = [max, max / 2, 0];
  const labelEvery = data.length > 16 ? 5 : data.length > 8 ? 2 : 1;

  return (
    <figure className="m-0">
      {series.length > 1 && (
        <figcaption className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: s.color }} aria-hidden />{s.name}
            </span>
          ))}
        </figcaption>
      )}
      <div className="flex gap-2" aria-describedby={tableId}>
        {/* y axis labels */}
        <div className="relative w-7 shrink-0 text-right text-[11px] tabular-nums text-subtle" style={{ height }} aria-hidden>
          {ticks.map((t, i) => (
            <span key={i} className="absolute right-0 -translate-y-1/2" style={{ top: `${(i / (ticks.length - 1)) * 100}%` }}>{Number.isInteger(t) ? t : t.toFixed(1)}</span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div ref={plot} className="relative" style={{ height }} onPointerLeave={() => setHover(null)}>
            {/* recessive grid */}
            {ticks.map((_, i) => (
              <div key={i} aria-hidden className={cn('absolute inset-x-0 border-t', i === ticks.length - 1 ? 'border-line-strong' : 'border-dashed border-line')} style={{ top: `${(i / (ticks.length - 1)) * 100}%` }} />
            ))}
            <div className="absolute inset-0 flex items-end gap-[3px] sm:gap-1">
              {data.map((d, i) => {
                const total = totals[i]!;
                const on = hover === i;
                return (
                  <button
                    key={i}
                    type="button"
                    tabIndex={0}
                    aria-label={`${d.long}: ${series.map((s) => `${s.name} ${unit(value(d, s.key))}`).join(', ')}`}
                    onPointerEnter={() => setHover(i)}
                    onClick={() => setHover(i)} // a tap: the pointer "leaves" as soon as the finger lifts
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                    className="group relative flex h-full min-w-0 flex-1 cursor-default flex-col justify-end rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span aria-hidden className={cn('absolute inset-0 rounded-md transition-colors', on && 'bg-hover')} />
                    {/* segments, bottom series first; 2px surface gap between them, rounded data end */}
                    <span className="relative mx-auto flex w-full max-w-7 flex-col-reverse gap-[2px]" style={{ height: `${(total / max) * 100}%` }}>
                      {series.map((s) => {
                        const v = value(d, s.key);
                        if (v === 0) return null;
                        return <span key={s.key} className="w-full first:rounded-b-[2px] last:rounded-t-[4px] transition-[filter]" style={{ flexGrow: v, flexBasis: 0, minHeight: 2, background: s.color, filter: on ? 'brightness(1.08)' : undefined }} />;
                      })}
                    </span>
                    {on && (
                      <span role="presentation" className={cn('glass-popover pointer-events-none absolute bottom-full z-dropdown mb-2 w-max min-w-40 rounded-xl px-3 py-2 text-left text-xs',
                        i < data.length / 3 ? 'left-0' : i > (data.length * 2) / 3 ? 'right-0' : 'left-1/2 -translate-x-1/2')}>
                        <span className="mb-1 block font-semibold text-fg">{d.long}</span>
                        {series.map((s) => (
                          <span key={s.key} className="flex items-center gap-2 py-0.5">
                            <span className="h-0.5 w-3 rounded-full" style={{ background: s.color }} aria-hidden />
                            <span className="font-semibold tabular-nums text-fg">{unit(value(d, s.key))}</span>
                            <span className="text-muted">{s.name}</span>
                          </span>
                        ))}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          {/* x axis labels */}
          <div className="mt-2 flex h-4 gap-[3px] text-[11px] text-subtle sm:gap-1" aria-hidden>
            {data.map((d, i) => (
              <span key={i} className="relative min-w-0 flex-1">
                {(data.length - 1 - i) % labelEvery === 0 && <span className={cn('absolute top-0 whitespace-nowrap', i === data.length - 1 - labelEvery && 'max-sm:hidden', i === data.length - 1 ? 'right-0' : 'left-1/2 -translate-x-1/2')}>{d.label}</span>}
              </span>
            ))}
          </div>
        </div>
      </div>
      {footer}
      {/* The wrapper is what hides it: a table ignores the 1px sr-only size and would widen the page. */}
      <div id={tableId} className="sr-only"><table>
        <caption>{label}</caption>
        <thead><tr><th scope="col">Day</th>{series.map((s) => <th key={s.key} scope="col">{s.name}</th>)}</tr></thead>
        <tbody>{data.map((d, i) => <tr key={i}><th scope="row">{d.long}</th>{series.map((s) => <td key={s.key}>{value(d, s.key)}</td>)}</tr>)}</tbody>
      </table></div>
    </figure>
  );
}

/** A thin proportion bar with a legend: share of each outcome. */
export function ShareBar({ parts, total }: { parts: { key: string; name: string; color: string; n: number }[]; total: number }) {
  return (
    <div className="space-y-4">
      <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-sunken" role="img" aria-label={parts.map((p) => `${p.name}: ${p.n}`).join(', ')}>
        {total > 0 && parts.filter((p) => p.n > 0).map((p) => <span key={p.key} className="h-full first:rounded-l-full last:rounded-r-full" style={{ flexGrow: p.n, background: p.color }} />)}
      </div>
      <dl className="space-y-2 text-sm">
        {parts.map((p) => (
          <div key={p.key} className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: p.color }} aria-hidden />
            <dt className="min-w-0 flex-1 truncate text-muted">{p.name}</dt>
            <dd className="tabular-nums font-semibold text-fg">{p.n}</dd>
            <dd className="w-10 text-right tabular-nums text-xs text-muted">{total ? Math.round((p.n / total) * 100) : 0}%</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
