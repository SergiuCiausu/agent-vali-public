import { useMemo, useState } from "react";
import { ArrowDown, ArrowRightLeft, ArrowUp, KanbanSquare, Search, Table2, Users } from "lucide-react";
import { cn, SectionHeader, StatusPill } from "@agent-vali/ui";
import { useI18n } from "../i18n";
import { href } from "../router";
import { ALL_STAGES, moveDeal, stagePosition, STATUS, useDeals, type Deal, type Stage } from "../data/deals";
import { ItemProgress, StageTag, useFmt } from "../components/deals/kit";
import { MoveDialog } from "../components/deals/move-dialog";

type View = "board" | "table";

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Mirrors the real app/(app)/deals/page.tsx + components/deals/deals-view.tsx: one column per stage, or a table. */
export function DealsPage() {
  const { t } = useI18n();
  return (
    <>
      <SectionHeader title={t({ en: "Opportunities", ro: "Oportunități" })} meta={t({ en: "Your opportunities, by stage.", ro: "Oportunitățile tale, pe etape." })} />
      <DealsView />
    </>
  );
}

function DealsView() {
  const { t } = useI18n();
  const all = useDeals();
  const [view, setView] = useState<View>("board");
  const [q, setQ] = useState("");
  const [moving, setMoving] = useState<{ deal: Deal; to?: Stage } | null>(null);

  const cards = useMemo(() => {
    const needle = fold(q.trim());
    return needle ? all.filter((c) => fold(`${c.name} ${c.client ?? ""}`).includes(needle)) : all;
  }, [all, q]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="relative w-full sm:w-72">
          <span className="sr-only">{t({ en: "Search by opportunity or client", ro: "Caută după oportunitate sau client" })}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--color-ink-400)]" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t({ en: "Search opportunity or client", ro: "Caută oportunitate sau client" })}
            className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] pl-9 pr-3 text-sm text-[var(--color-ink-900)] placeholder:text-[var(--color-ink-400)] focus:border-[var(--color-brand-500)] focus:outline-none"
          />
        </label>
        <Segmented value={view} onChange={setView} />
      </div>

      {view === "board" ? (
        <BoardView
          cards={cards}
          onDrop={(c, to) => {
            if (c.stage !== to) moveDeal(c.id, to);
          }}
          onMove={(c) => setMoving({ deal: c })}
        />
      ) : (
        <TableView cards={cards} />
      )}
      {moving && <MoveDialog deal={moving.deal} initialTo={moving.to} onClose={() => setMoving(null)} />}
    </div>
  );
}

function Segmented({ value, onChange }: { value: View; onChange: (v: View) => void }) {
  const { t } = useI18n();
  const opts: Array<{ v: View; label: string; icon: typeof Table2 }> = [
    { v: "board", label: t({ en: "Columns", ro: "Coloane" }), icon: KanbanSquare },
    { v: "table", label: t({ en: "Table", ro: "Tabel" }), icon: Table2 },
  ];
  return (
    <div role="radiogroup" aria-label={t({ en: "View", ro: "Mod de afișare" })} className="inline-flex rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] p-0.5">
      {opts.map(({ v, label, icon: Icon }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "inline-flex h-9 items-center gap-2 rounded-[calc(var(--radius-md)-2px)] px-3 text-sm font-medium transition-colors",
            value === v ? "bg-[var(--color-brand-50)] text-[var(--color-brand-700)]" : "text-[var(--color-ink-700)] hover:bg-[var(--color-ink-100)]",
          )}
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}

const DRAG_TYPE = "application/x-agent-vali-deal";

function BoardView({ cards, onDrop, onMove }: { cards: Deal[]; onDrop: (c: Deal, to: Stage) => void; onMove: (c: Deal) => void }) {
  const { t } = useI18n();
  const [over, setOver] = useState<Stage | null>(null);
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2 md:-mx-8 md:px-8">
      <div className="flex snap-x gap-3">
        {ALL_STAGES.map((stage) => {
          const colCards = cards.filter((c) => c.stage === stage);
          return (
            <section key={stage} aria-label={stage} className="flex w-72 shrink-0 snap-start flex-col gap-2">
              <header className="flex items-center justify-between gap-2 px-1">
                <StageTag stage={stage} />
                <span className="font-mono text-xs text-[var(--color-ink-500)]">{colCards.length}</span>
              </header>
              <div
                onDragOver={(e) => {
                  if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (over !== stage) setOver(stage);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(null);
                  const card = cards.find((c) => c.id === e.dataTransfer.getData(DRAG_TYPE));
                  if (card && !card.owner) onDrop(card, stage);
                }}
                className={cn(
                  "flex min-h-24 flex-col gap-2 rounded-[var(--radius-lg)] bg-[var(--color-ink-100)] p-2 transition-colors",
                  over === stage && "bg-[var(--color-brand-50)] outline-2 outline-dashed outline-[var(--color-brand-400)]",
                )}
              >
                {colCards.length === 0 ? (
                  <p className="px-2 py-6 text-center text-xs text-[var(--color-ink-500)]">{over === stage ? t({ en: "Drop here", ro: "Lasă aici" }) : t({ en: "Nothing here.", ro: "Nimic aici." })}</p>
                ) : (
                  colCards.map((c) => <DealCard key={c.id} c={c} onMove={() => onMove(c)} />)
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function DealCard({ c, onMove }: { c: Deal; onMove: () => void }) {
  const f = useFmt();
  const { t } = f;
  const canAct = !c.owner;
  const status = STATUS[c.status];
  return (
    <div
      draggable={canAct}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, c.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className={cn(
        "relative rounded-[var(--radius-md)] bg-[var(--color-surface)] shadow-[var(--shadow-sm)] transition-shadow hover:shadow-[var(--shadow-md)]",
        canAct && "cursor-grab active:cursor-grabbing",
      )}
    >
      <a href={href.deal(c.id)} draggable={false} className="block rounded-[var(--radius-md)] p-3 pr-11 focus-visible:outline-2 focus-visible:outline-[var(--color-brand-500)]">
        <div className="truncate text-xs text-[var(--color-ink-500)]">{c.client ?? t({ en: "No client", ro: "Fără client" })}</div>
        <div className="mt-0.5 line-clamp-2 text-sm font-medium text-[var(--color-ink-900)]">{c.name}</div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <StatusPill tone={status.tone}>{t(status.label)}</StatusPill>
          {c.amount !== null && <span className="font-mono text-xs text-[var(--color-ink-900)]">{f.cur(c.amount)}</span>}
        </div>
        <ItemProgress deal={c} compact className="mt-2" />
        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-[var(--color-ink-500)]">
          <span>
            {t({ en: "In stage since ", ro: "În etapă din " })}
            <span className="font-mono text-[var(--color-ink-900)]">{f.day(c.stageEntered)}</span>
          </span>
        </div>
        {c.owner && (
          <div className="mt-2 flex items-center gap-1.5 text-xs text-[var(--color-ink-500)]">
            <Users className="size-3.5" aria-hidden />
            <span className="truncate">{c.owner}</span>
          </div>
        )}
      </a>
      {/* Touch and keyboard: the same move without dragging. */}
      {canAct && (
        <button
          type="button"
          onClick={onMove}
          aria-label={t({ en: `Move ${c.name}`, ro: `Mută ${c.name}` })}
          title={t({ en: "Move to another stage", ro: "Mută în altă etapă" })}
          className="absolute top-1.5 right-1.5 grid size-9 place-items-center rounded-[var(--radius-sm)] text-[var(--color-ink-400)] hover:bg-[var(--color-ink-100)] hover:text-[var(--color-ink-900)] focus-visible:outline-2 focus-visible:outline-[var(--color-brand-500)]"
        >
          <ArrowRightLeft className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

type SortKey = "name" | "client" | "stage" | "amount" | "entered";

function TableView({ cards }: { cards: Deal[] }) {
  const f = useFmt();
  const { t } = f;
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "entered", dir: -1 });
  const sorted = useMemo(() => {
    const val = (c: Deal): string | number => {
      switch (sort.key) {
        case "name": return fold(c.name);
        case "client": return fold(c.client ?? "");
        case "stage": return stagePosition(c.stage)?.position ?? 99;
        case "amount": return c.amount ?? -1;
        case "entered": return c.stageEntered;
      }
    };
    return [...cards].sort((a, b) => {
      const x = val(a), y = val(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [cards, sort]);

  const th = (key: SortKey, label: string, className?: string) => {
    const active = sort.key === key;
    return (
      <th scope="col" aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className={cn("px-3 py-2 font-medium", className)}>
        <button type="button" onClick={() => setSort({ key, dir: active ? (sort.dir === 1 ? -1 : 1) : 1 })} className="inline-flex items-center gap-1 hover:text-[var(--color-ink-900)]">
          {label}
          {active && (sort.dir === 1 ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className="size-3.5" aria-hidden />)}
        </button>
      </th>
    );
  };

  if (cards.length === 0) return <p className="text-sm text-[var(--color-ink-500)]">{t({ en: "No opportunity matches the search.", ro: "Nicio oportunitate nu se potrivește căutării." })}</p>;

  return (
    <div className="overflow-x-auto rounded-[var(--radius-lg)] bg-[var(--color-surface)] shadow-[var(--shadow-sm)]">
      <table className="w-full min-w-[960px] text-left text-sm">
        <thead className="border-b border-[var(--color-ink-200)] text-xs text-[var(--color-ink-500)]">
          <tr>
            {th("name", t({ en: "Opportunity", ro: "Oportunitate" }))}
            {th("client", t({ en: "Client", ro: "Client" }))}
            {th("stage", t({ en: "Stage", ro: "Etapă" }))}
            <th scope="col" className="px-3 py-2 font-medium">Status</th>
            <th scope="col" className="px-3 py-2 font-medium">{t({ en: "Pieces / equipment", ro: "Piese / echipamente" })}</th>
            {th("amount", t({ en: "Value", ro: "Valoare" }), "text-right")}
            <th scope="col" className="px-3 py-2 font-medium">{t({ en: "Closing", ro: "Închidere" })}</th>
            <th scope="col" className="px-3 py-2 font-medium">{t({ en: "Owner", ro: "Proprietar" })}</th>
            {th("entered", t({ en: "In stage since", ro: "În etapă din" }))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((c) => (
            <tr key={c.id} className="border-b border-[var(--color-ink-100)] last:border-0 hover:bg-[var(--color-ink-50)]">
              <td className="max-w-64 px-3 py-2">
                <a href={href.deal(c.id)} className="block truncate font-medium text-[var(--color-ink-900)] hover:text-[var(--color-brand-600)]">
                  {c.name}
                </a>
              </td>
              <td className="max-w-48 truncate px-3 py-2 text-[var(--color-ink-900)]">{c.client ?? "—"}</td>
              <td className="px-3 py-2"><StageTag stage={c.stage} /></td>
              <td className="px-3 py-2">
                <StatusPill tone={STATUS[c.status].tone}>{t(STATUS[c.status].label)}</StatusPill>
              </td>
              <td className="w-56 px-3 py-2">
                {c.items.length > 0 ? <ItemProgress deal={c} compact /> : <span className="text-[var(--color-ink-500)]">—</span>}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[var(--color-ink-900)]">{c.amount !== null ? f.cur(c.amount) : "—"}</td>
              <td className="whitespace-nowrap px-3 py-2 font-mono text-[var(--color-ink-900)]">{c.closingDate ? f.day(c.closingDate) : "—"}</td>
              <td className="whitespace-nowrap px-3 py-2 text-[var(--color-ink-500)]">{c.owner ?? t({ en: "You", ro: "Tu" })}</td>
              <td className="whitespace-nowrap px-3 py-2 font-mono text-[var(--color-ink-900)]">{f.day(c.stageEntered)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
