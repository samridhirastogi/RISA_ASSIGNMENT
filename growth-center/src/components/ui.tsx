"use client";
import { VERDICT_STYLE } from "@/lib/client";

export function VerdictBadge({ v }: { v: string }) {
  const s = VERDICT_STYLE[v] ?? VERDICT_STYLE.MAINTAIN;
  return (
    <span title={s.hint} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${s.cls}`}>
      <span aria-hidden className="text-[9px]">{s.icon}</span>{s.label}
    </span>
  );
}

export function Progress({ value, goal, label }: { value: number; goal: number; label?: string }) {
  const p = goal ? value / goal : 0;
  const color = p >= 1 ? "#0aac23" : p >= 0.9 ? "#257de0" : p >= 0.75 ? "#fbb315" : "#dc3c3d";
  return (
    <div aria-label={label} className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
      <div className="h-full rounded-full" style={{ width: `${Math.min(100, p * 100)}%`, background: color }} />
    </div>
  );
}

export function Swatch({ color }: { color: string }) {
  return <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color }} />;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500">{children}</div>;
}

export function PageTitle({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h1 className="text-lg font-semibold">{title}</h1>
        {sub && <p className="text-sm text-zinc-500">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function ChartTip({ active, payload, label, fmt }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs shadow-lg">
      {label != null && <div className="mb-1 font-medium text-zinc-900">{label}</div>}
      {payload.map((p: any) => (
        <div key={p.dataKey} className="flex items-center gap-2 text-zinc-700">
          <span className="inline-block h-2 w-2 rounded-sm" style={{ background: p.color ?? p.fill }} />
          <span>{p.name}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums text-zinc-900">{fmt ? fmt(p.value, p) : p.value}</span>
        </div>
      ))}
    </div>
  );
}
