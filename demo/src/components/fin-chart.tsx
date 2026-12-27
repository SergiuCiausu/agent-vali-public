import { useI18n } from "../i18n";
import { money } from "../format";
import type { FinancialYear } from "../data/mock";

/** Turnover bars with profit as a line, one column per filed year. */
export function FinChart({ years }: { years: FinancialYear[] }) {
  const { lang, t } = useI18n();
  const W = 560;
  const H = 200;
  const pad = { l: 8, r: 8, t: 12, b: 26 };
  const max = Math.max(...years.map((y) => y.turnover), 1);
  const minProfit = Math.min(0, ...years.map((y) => y.profit));
  const span = max - minProfit;
  const y = (v: number) => pad.t + ((max - v) / span) * (H - pad.t - pad.b);
  const step = (W - pad.l - pad.r) / years.length;
  const bw = Math.min(46, step * 0.56);
  const pts = years.map((yr, i) => `${pad.l + step * i + step / 2},${y(yr.profit)}`).join(" ");
  const summary = years.map((yr) => `${yr.year}: ${money(yr.turnover, lang, true)}`).join(", ");
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${t({ en: "Turnover by year", ro: "Cifra de afaceri pe ani" })}: ${summary}`}>
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="var(--color-ink-200)" />
        {years.map((yr, i) => {
          const x = pad.l + step * i + (step - bw) / 2;
          return (
            <g key={yr.year}>
              <rect x={x} y={y(yr.turnover)} width={bw} height={Math.max(1, y(0) - y(yr.turnover))} rx={3} fill="var(--color-brand-200)">
                <title>{`${yr.year}: ${money(yr.turnover, lang)}`}</title>
              </rect>
              <text x={x + bw / 2} y={H - 8} textAnchor="middle" className="fill-[var(--color-ink-500)] text-[11px]">
                {yr.year}
              </text>
            </g>
          );
        })}
        <polyline points={pts} fill="none" stroke="var(--color-brand-700)" strokeWidth={2} strokeLinejoin="round" />
        {years.map((yr, i) => (
          <circle key={yr.year} cx={pad.l + step * i + step / 2} cy={y(yr.profit)} r={3.5} fill={yr.profit < 0 ? "var(--color-danger)" : "var(--color-brand-700)"}>
            <title>{`${yr.year}: ${money(yr.profit, lang)}`}</title>
          </circle>
        ))}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-4 text-xs text-[var(--color-ink-500)]">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-[var(--color-brand-200)]" /> {t({ en: "Turnover", ro: "Cifra de afaceri" })}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 bg-[var(--color-brand-700)]" /> {t({ en: "Net result", ro: "Rezultat net" })}
        </span>
      </figcaption>
    </figure>
  );
}
