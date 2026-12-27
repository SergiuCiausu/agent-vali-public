import { cn } from "@agent-vali/ui";
import { useI18n, type Bi } from "../../i18n";

type Tile = { key: string; value: string; label: Bi; note: Bi | null; alert?: boolean; prompt: string };

/** The day at a glance (made-up figures). A tap asks the tile's question. */
const TILES: Tile[] = [
  { key: "new", value: "2", label: { en: "new opportunities", ro: "oportunități noi" }, note: { en: "1 unread", ro: "1 necitită" }, alert: true, prompt: "Ce oportunități noi am?" },
  { key: "todo", value: "4", label: { en: "tasks today", ro: "sarcini azi" }, note: { en: "2 overdue", ro: "2 restante" }, alert: true, prompt: "Ce am de făcut azi?" },
  { key: "offers", value: "3", label: { en: "offers sent", ro: "oferte trimise" }, note: { en: "this week", ro: "săptămâna asta" }, prompt: "Ce oferte am trimise?" },
  { key: "orders", value: "2", label: { en: "late orders", ro: "comenzi întârziate" }, note: { en: "3 days on average", ro: "3 zile în medie" }, alert: true, prompt: "câte comenzi de la nord flux sunt întârziate" },
  { key: "deliveries", value: "1", label: { en: "delivery today", ro: "livrare azi" }, note: null, prompt: "Ce livrări am azi?" },
];

const TILE =
  "flex min-w-28 shrink-0 snap-start flex-col items-start gap-0.5 rounded-[var(--radius-md)] border border-[var(--color-night-800)] bg-[var(--color-night-900)] px-3 py-2 text-left md:min-w-0 md:shrink";

export function KpiStrip({ onAsk, disabled, dimmed }: { onAsk: (prompt: string) => void; disabled?: boolean; dimmed?: boolean }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t({ en: "At a glance", ro: "Pe scurt" })} className={cn("w-full shrink-0 transition-opacity duration-300 motion-reduce:transition-none", dimmed ? "opacity-40" : "opacity-100")}>
      <ul className="mx-auto flex w-full max-w-3xl snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:grid md:grid-cols-5 md:overflow-visible">
        {TILES.map((x) => (
          <li key={x.key} className="contents">
            <button
              type="button"
              onClick={() => onAsk(x.prompt)}
              disabled={disabled}
              title={x.prompt}
              className={cn(
                TILE,
                "cursor-pointer transition-colors hover:border-[var(--color-night-line)] hover:bg-[var(--color-night-800)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-night-accent)] disabled:cursor-not-allowed",
              )}
            >
              <span className="max-w-full truncate text-lg leading-tight font-semibold text-[var(--color-night-text)] tabular-nums">{x.value}</span>
              <span className="max-w-full truncate text-xs text-[var(--color-night-muted)]">{t(x.label)}</span>
              <span className={cn("max-w-full truncate text-xs tabular-nums", x.alert ? "text-[var(--color-night-accent)]" : "text-[var(--color-night-muted)]")}>
                {x.note ? t(x.note) : " "}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
