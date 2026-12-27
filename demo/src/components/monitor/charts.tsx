import { useState, type ReactNode } from "react";
import { useI18n, type Lang } from "../../i18n";

/**
 * The AI monitor's charts, plain SVG, laid out like the real app's. Colours are three
 * categorical slots; text stays in the ink tokens; colour marks identity only, next to a legend.
 */
export const SERIES = ["#257de0", "#f47230", "#00b894"] as const;

const W = 640;
const H = 220;
const PAD = { top: 16, right: 56, bottom: 28, left: 48 };
const plotW = W - PAD.left - PAD.right;
const plotH = H - PAD.top - PAD.bottom;

const dec = (n: number, lang: Lang) => (lang === "ro" ? n.toFixed(1).replace(".", ",") : n.toFixed(1));
export const msText = (ms: number | null | undefined, lang: Lang): string => (ms == null ? "—" : ms < 1000 ? `${Math.round(ms)} ms` : `${dec(ms / 1000, lang)} s`);
export const tokText = (n: number | null | undefined, lang: Lang): string => (n == null ? "—" : n < 1000 ? String(Math.round(n)) : `${dec(n / 1000, lang)}k`);

/** Difficulty names: the stored values are Romanian, the label follows the language. */
export const DIFF_LABEL: Record<string, { en: string; ro: string }> = {
  simplu: { en: "simple", ro: "simplu" },
  mediu: { en: "medium", ro: "mediu" },
  complex: { en: "complex", ro: "complex" },
};

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v)!;
}

function Legend({ items }: { items: Array<{ label: string; color: string }> }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--color-ink-700)]">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span aria-hidden className="inline-block size-2.5 rounded-full" style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

function Tip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  // x, y in viewBox units; placed as a percentage so it follows the SVG's scaling.
  const left = (x / W) * 100;
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 -translate-y-full whitespace-nowrap rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink-900)] shadow-[var(--shadow-sm)]"
      style={{ left: `${left}%`, top: `${(y / H) * 100}%`, transform: `translate(${left > 60 ? "-100%" : "0"}, -110%)` }}
    >
      {children}
    </div>
  );
}

function TableView({ caption, head, rows }: { caption: string; head: string[]; rows: Array<Array<string | number>> }) {
  const { t } = useI18n();
  return (
    <details className="mt-2 text-xs text-[var(--color-ink-700)]">
      <summary className="cursor-pointer select-none text-[var(--color-ink-500)]">{t({ en: "Table", ro: "Tabel" })}</summary>
      <table className="mt-2 w-full border-collapse text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} className="border-b border-[var(--color-ink-200)] py-1 pr-3 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className="border-b border-[var(--color-ink-100)] py-1 pr-3 font-mono">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

/** Typical (p50) and slow (p95) answer time per day: one axis, two lines named at their ends. */
export function LatencyChart({ days }: { days: Array<{ day: string; n: number; p50: number; p95: number }> }) {
  const { t, lang } = useI18n();
  const [hover, setHover] = useState<number | null>(null);
  if (!days.length) return <Empty />;
  const max = niceMax(Math.max(...days.map((d) => d.p95)));
  const x = (i: number) => PAD.left + (days.length === 1 ? plotW / 2 : (i / (days.length - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const path = (key: "p50" | "p95") => days.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d[key])}`).join(" ");
  const ticks = [0, max / 2, max];
  const last = days.length - 1;
  const step = days.length > 1 ? plotW / (days.length - 1) : plotW;
  return (
    <figure>
      <Legend
        items={[
          { label: t({ en: "Typical (p50)", ro: "Tipic (p50)" }), color: SERIES[0] },
          { label: t({ en: "Slow (p95)", ro: "Lent (p95)" }), color: SERIES[1] },
        ]}
      />
      <div className="relative mt-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t({ en: "Answer time per day, typical and slow", ro: "Timpul de răspuns pe zile, tipic și lent" })}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--color-ink-100)" />
              <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end" className="fill-[var(--color-ink-500)] text-[10px]">
                {msText(v, lang)}
              </text>
            </g>
          ))}
          {days.map((d, i) =>
            i === 0 || i === last || days.length <= 8 ? (
              <text key={d.day} x={x(i)} y={H - 8} textAnchor="middle" className="fill-[var(--color-ink-500)] text-[10px]">
                {d.day.slice(5)}
              </text>
            ) : null,
          )}
          {hover !== null ? <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + plotH} stroke="var(--color-ink-300)" /> : null}
          {(["p95", "p50"] as const).map((k) => (
            <g key={k}>
              <path d={path(k)} fill="none" stroke={k === "p50" ? SERIES[0] : SERIES[1]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {days.length <= 31
                ? days.map((d, i) => <circle key={d.day} cx={x(i)} cy={y(d[k])} r={hover === i ? 4.5 : 3} fill={k === "p50" ? SERIES[0] : SERIES[1]} stroke="var(--color-surface)" strokeWidth={2} />)
                : null}
              <text x={x(last) + 8} y={y(days[last]![k]) + 4} className="fill-[var(--color-ink-700)] text-[10px]">
                {k}
              </text>
            </g>
          ))}
          {days.map((d, i) => (
            <rect key={d.day} x={x(i) - step / 2} y={PAD.top} width={step} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
          ))}
        </svg>
        {hover !== null ? (
          <Tip x={x(hover)} y={y(days[hover]!.p95)}>
            <div className="font-medium">{days[hover]!.day}</div>
            <div>
              {t({ en: "Typical", ro: "Tipic" })} {msText(days[hover]!.p50, lang)} · {t({ en: "slow", ro: "lent" })} {msText(days[hover]!.p95, lang)}
            </div>
            <div className="text-[var(--color-ink-500)]">
              {days[hover]!.n} {t({ en: "messages", ro: "mesaje" })}
            </div>
          </Tip>
        ) : null}
      </div>
      <TableView
        caption={t({ en: "Answer time per day", ro: "Timpul de răspuns pe zile" })}
        head={[t({ en: "Day", ro: "Zi" }), t({ en: "Messages", ro: "Mesaje" }), "p50", "p95"]}
        rows={days.map((d) => [d.day, d.n, msText(d.p50, lang), msText(d.p95, lang)])}
      />
    </figure>
  );
}

const DIFF = ["simplu", "mediu", "complex"] as const;

/** Answer time against context size, one dot per message, coloured by difficulty. */
export function ScatterChart({ points }: { points: Array<{ context: number; ms: number; difficulty: string }> }) {
  const { t, lang } = useI18n();
  const [hover, setHover] = useState<number | null>(null);
  if (!points.length) return <Empty />;
  const maxX = niceMax(Math.max(...points.map((p) => p.context)));
  const maxY = niceMax(Math.max(...points.map((p) => p.ms)));
  const x = (v: number) => PAD.left + (v / maxX) * plotW;
  const y = (v: number) => PAD.top + plotH - (v / maxY) * plotH;
  const color = (d: string) => SERIES[Math.max(0, DIFF.indexOf(d as (typeof DIFF)[number]))]!;
  const h = hover !== null ? points[hover]! : null;
  const tok = t({ en: "tokens", ro: "tokeni" });
  return (
    <figure>
      <Legend items={DIFF.map((d, i) => ({ label: t(DIFF_LABEL[d]!), color: SERIES[i]! }))} />
      <div className="relative mt-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t({ en: "Answer time against context size", ro: "Timpul de răspuns față de mărimea contextului" })}>
          {[0, maxY / 2, maxY].map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--color-ink-100)" />
              <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end" className="fill-[var(--color-ink-500)] text-[10px]">
                {msText(v, lang)}
              </text>
            </g>
          ))}
          {[0, maxX / 2, maxX].map((v) => (
            <text key={v} x={x(v)} y={H - 8} textAnchor="middle" className="fill-[var(--color-ink-500)] text-[10px]">
              {tokText(v, lang)} {tok}
            </text>
          ))}
          {points.map((p, i) => (
            <circle key={i} cx={x(p.context)} cy={y(p.ms)} r={hover === i ? 6 : 4.5} fill={color(p.difficulty)} fillOpacity={0.85} stroke="var(--color-surface)" strokeWidth={2} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <title>{`${t(DIFF_LABEL[p.difficulty] ?? { en: p.difficulty, ro: p.difficulty })}: ${msText(p.ms, lang)}, ${tokText(p.context, lang)} ${tok}`}</title>
            </circle>
          ))}
        </svg>
        {h ? (
          <Tip x={x(h.context)} y={y(h.ms)}>
            <div className="font-medium">{t(DIFF_LABEL[h.difficulty] ?? { en: h.difficulty, ro: h.difficulty })}</div>
            <div>
              {msText(h.ms, lang)} · {tokText(h.context, lang)} {t({ en: "tokens of context", ro: "tokeni context" })}
            </div>
          </Tip>
        ) : null}
      </div>
    </figure>
  );
}

/** Most used tools: one series, so one colour and no legend. */
export function ToolBars({ tools }: { tools: Array<{ tool: string; n: number; avgMs: number; errors: number }> }) {
  const { t, lang } = useI18n();
  if (!tools.length) return <Empty text={t({ en: "No tools used in this period.", ro: "Nicio unealtă folosită în perioada aleasă." })} />;
  const max = Math.max(...tools.map((x) => x.n));
  const errs = t({ en: "errors", ro: "erori" });
  return (
    <figure>
      <ul className="space-y-1.5">
        {tools.map((x) => (
          <li
            key={x.tool}
            className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-xs"
            title={`${x.n} ${t({ en: "calls, on average", ro: "apeluri, în medie" })} ${msText(x.avgMs, lang)}${x.errors ? `, ${x.errors} ${errs}` : ""}`}
          >
            <span className="truncate font-mono text-[var(--color-ink-700)]">{x.tool}</span>
            <span className="h-3 rounded-r-[4px]" style={{ width: `${Math.max(2, (x.n / max) * 100)}%`, background: SERIES[0] }} />
            <span className="whitespace-nowrap font-mono text-[var(--color-ink-700)]">
              {x.n} · {msText(x.avgMs, lang)}
              {x.errors ? (
                <span className="text-[var(--color-danger)]">
                  {" "}
                  · {x.errors} {errs}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function Empty({ text }: { text?: string }) {
  const { t } = useI18n();
  return <p className="py-8 text-center text-sm text-[var(--color-ink-500)]">{text ?? t({ en: "No data in this period yet.", ro: "Încă nu sunt date în perioada aleasă." })}</p>;
}
