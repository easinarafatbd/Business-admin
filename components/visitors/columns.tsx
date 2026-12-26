import { cn, nf } from "@/lib/utils";

/** One series of columns, with a number on hover or focus and a table underneath. */
export function Columns({ rows, unit, format = (n) => nf.format(n) }: { rows: { label: string; short?: string; value: number }[]; unit: string; format?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 50000].find((s) => max / s <= 4) ?? Math.ceil(max / 4);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const every = Math.ceil(rows.length / 8);
  return (
    <div>
      <div className="flex gap-3">
        <div className="relative h-44 w-8 shrink-0 text-right text-[11px] tabular-nums text-muted">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>{format(t)}</span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-44">
            {ticks.map((t) => (
              <span key={t} aria-hidden className="absolute inset-x-0 h-px bg-line" style={{ bottom: `${(t / top) * 100}%` }} />
            ))}
            <div className="absolute inset-0 flex">
              {rows.map((r, i) => (
                <div key={r.label} tabIndex={0} aria-label={`${r.label}: ${format(r.value)} ${unit}`} className="group relative flex h-full min-w-0 flex-1 items-end justify-center px-px outline-none">
                  <span className="w-full max-w-6 rounded-t bg-accent transition-opacity group-hover:opacity-80 group-focus-visible:ring-2 group-focus-visible:ring-accent-soft" style={{ height: `${(r.value / top) * 100}%`, minHeight: r.value ? 3 : 0 }} />
                  <span
                    className={cn(
                      "pointer-events-none absolute top-0 z-10 hidden whitespace-nowrap rounded-lg border border-line-strong bg-surface-2 px-2.5 py-1.5 text-xs shadow-lg group-hover:block group-focus-visible:block",
                      i < rows.length / 4 ? "left-0" : i > (rows.length * 3) / 4 ? "right-0" : "left-1/2 -translate-x-1/2"
                    )}
                  >
                    <b>{format(r.value)}</b> {unit}
                    <span className="block text-muted">{r.label}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div aria-hidden className="mt-2 flex text-[11px] text-muted">
            {rows.map((r, i) => (
              <span key={r.label} className="relative h-4 min-w-0 flex-1">
                {(rows.length - 1 - i) % every === 0 && <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{r.short ?? r.label}</span>}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details className="mt-3 text-xs text-muted">
        <summary className="cursor-pointer hover:text-fg">Show as a table</summary>
        <table className="mt-2 w-full max-w-sm">
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t border-line"><td className="py-1">{r.label}</td><td className="py-1 text-right tabular-nums text-fg">{format(r.value)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

/** Ranked list with a thin bar behind each number. */
export function Ranked({ title, rows, empty = "Nothing yet" }: { title: string; rows: { name: string; n: number; note?: string }[]; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <div>
      <h2 className="text-sm font-medium">{title}</h2>
      {rows.length === 0 && <p className="mt-4 text-sm text-muted">{empty}</p>}
      <ul className="mt-4 space-y-3">
        {rows.map((r) => (
          <li key={r.name}>
            <div className="flex justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{r.name}</span>
              <span className="shrink-0 tabular-nums">{nf.format(r.n)}{r.note && <span className="ml-2 text-xs text-muted">{r.note}</span>}</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: `${(r.n / max) * 100}%` }} /></div>
          </li>
        ))}
      </ul>
    </div>
  );
}
