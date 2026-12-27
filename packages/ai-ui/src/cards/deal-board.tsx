import { useContext, useEffect, useId, useRef, useState } from "react";
import { ChevronRight, Loader2, Plus, Search } from "lucide-react";
import { Button, CardGrid, ProviderContact, StatusPill, cn } from "@agent-vali/ui";
import { CardActionsContext } from "./actions";
import { boardPieces, boardSummary, canStillChange, isFocus, openAtFirst, pieceLine, type BoardData, type BoardOption, type BoardPiece, type BoardPrice, type BoardRequest, type ByHand } from "./board-data";
import { CardFrame, DealOpen, Folded, linkAction } from "./cards";
import type { MatchData, WebResultsData } from "./data";
import { DraftTile, homes, PickAll, PickBar, PickTile, usePicker, type Picker, type PickOption } from "./picker";
import { NEXT_ASK, ReadPrice, searchText, StillTile, SUPPLIER_TONE } from "./suppliers";
import { NeedDetails } from "./need-details";
import { Unsure } from "./need";

/** Suppliers to choose shown per piece before "Încă N". */
const FIRST = 8;

const toPick = (o: BoardOption): PickOption[] => (o.pick ? [{ key: o.key, who: o.who, site: o.site, pick: o.pick }] : []);

/**
 * One opportunity in one view (docs/opportunity-tabs-plan.md, step 3). Per
 * piece: who was asked, with the text, the state or the prices; then who else
 * can be asked. One bar for every tick.
 */
export function DealBoard({ data, matches, web, focus, focusKey, section = false }: { /** Inside the opportunity's sections: its name, client and stage are already above. */ section?: boolean; data: BoardData; /** Undefined until loaded. */ matches: MatchData | undefined; web: WebResultsData | undefined; /** Ids of the pieces or requests asked about. */ focus?: string[]; /** Changes with every question: the pieces asked about open again, the others fold. */ focusKey?: string }) {
  const { prepare, editNeed, ask, asking } = useContext(CardActionsContext);
  const scope = useId();
  const pieces = boardPieces(data, matches, web);
  const about = pieces.filter((p) => isFocus(p, focus));

  // Set once: a piece doesn't fold by itself while the user looks at it. One added later starts open.
  const [start] = useState(() => ({ seen: new Set(pieces.map((p) => p.item.id)), open: openAtFirst(pieces, focus) }));
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const isOpen = (p: BoardPiece) => toggled[p.item.id] ?? (start.seen.has(p.item.id) ? start.open.has(p.item.id) : !p.done);

  // A request just made is in the view a moment after the question is: the pieces open when it is there.
  const [shownKey, setShownKey] = useState(about.length ? focusKey : undefined);
  if (about.length && focusKey !== shownKey) {
    setShownKey(focusKey);
    setToggled(Object.fromEntries(pieces.map((p) => [p.item.id, about.includes(p)])));
  }
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (shownKey === undefined) return;
    for (const el of list.current?.querySelectorAll("[data-focus]") ?? []) el.animate([{ boxShadow: "inset 0 0 0 2px var(--color-brand-500)" }, { boxShadow: "inset 0 0 0 2px transparent" }], { duration: 1600, easing: "ease-out" });
  }, [shownKey]);

  const canPick = data.canAct && !!prepare;
  const options = (list: BoardOption[]) => (canPick ? list.flatMap(toPick) : []);
  const picker = usePicker(data.dealId, pieces.flatMap((p) => options(p.options)));
  const notAsked = (p: BoardPiece) => options(p.options.filter((o) => o.inAll));
  // A request's text is under the first open piece it is for.
  const home = homes(pieces.filter(isOpen).map((p) => ({ pieceId: p.item.id, name: p.item.description, drafts: p.requests })));
  const toSend = data.requests.filter((r) => canStillChange(r.status) && r.channel !== "web");
  const toSearch = data.requests.filter((r) => r.unsearched > 0);
  const summary = boardSummary(data);

  return (
    <CardFrame
      title={section ? "Pe fiecare piesă" : data.deal}
      action={
        <span className="flex shrink-0 items-center gap-3">
          {data.canAct && editNeed && (
            <button type="button" className={linkAction} onClick={() => editNeed(data.dealId)}>
              Modifică
            </button>
          )}
          {!section && <DealOpen id={data.dealId} label={data.deal} />}
        </span>
      }
    >
      <div className="flex flex-col gap-1.5 border-b empty:hidden border-[var(--color-ink-100)] px-3 py-2 text-xs text-[var(--color-ink-500)]">
        {!section && <p>{[data.client, data.stage].filter(Boolean).join(" · ")}</p>}
        {!section && summary && <p className="text-[var(--color-ink-900)]">{summary}</p>}
        {!data.canAct && <p>E oportunitatea unui coleg: vezi piesele și furnizorii găsiți pe web, nu și cererile.</p>}
        {ask && (toSearch.length > 1 || data.canCompare) && (
          <span className="flex flex-wrap gap-2">
            {toSearch.length > 1 && (
              <Button size="sm" variant="secondary" className="h-8 px-2.5 text-xs" disabled={asking} onClick={() => ask(`Caută prețurile pe site la toți furnizorii de pe site: ${toSearch.map((r) => r.provider).join(", ")}.`, { dealId: data.dealId })}>
                <Search className="size-3.5" aria-hidden />
                Caută prețurile pe toate cele {toSearch.length} site-uri
              </Button>
            )}
            {data.canCompare && (
              <Button size="sm" variant="secondary" className="h-8 px-2.5 text-xs" disabled={asking} onClick={() => ask(`Compară ofertele pentru ${data.deal}.`, { dealId: data.dealId })}>
                {data.allIn ? "Compară ofertele" : "Compară ce a venit până acum"}
              </Button>
            )}
          </span>
        )}
      </div>
      {/* Before the pieces: no request leaves for them until it is answered. */}
      {data.canAct && <Unsure dealId={data.dealId} list={matches?.unsure} />}
      {pieces.length === 0 ? (
        <p className="px-3 py-3 text-sm text-[var(--color-ink-700)]">{data.split?.status === "running" ? "Se împarte nevoia în piese…" : (data.split?.error ?? "Nicio piesă încă: nevoia nu e procesată.")}</p>
      ) : (
        <ol ref={list} className="divide-y divide-[var(--color-ink-100)]">
          {pieces.map((p, n) => (
            <Piece
              key={p.item.id}
              p={p}
              no={n + 1}
              focused={about.includes(p)}
              open={isOpen(p)}
              onToggle={() => setToggled((t) => ({ ...t, [p.item.id]: !isOpen(p) }))}
              picker={picker}
              notAsked={notAsked(p)}
              data={data}
              home={home}
              scope={scope}
              loading={!web || (data.canAct && !matches)}
            />
          ))}
        </ol>
      )}
      <NeedDetails dealId={data.dealId} list={data.details} legacy={data.split?.questions} />
      {data.byHand.length > 0 && <SentByHand list={data.byHand} />}
      {/* "Toți": the pieces still without a price, the suppliers nobody wrote to. */}
      <PickBar picker={picker} dealId={data.dealId} drafts={toSend} all={pieces.filter((p) => !p.done).flatMap(notAsked)} />
    </CardFrame>
  );
}

type PieceProps = {
  p: BoardPiece;
  no: number;
  /** Asked about: marked for a moment, and what the column scrolls to. */
  focused: boolean;
  open: boolean;
  onToggle: () => void;
  picker: Picker;
  /** What "Toți" ticks here. */
  notAsked: PickOption[];
  data: BoardData;
  home: ReturnType<typeof homes>;
  scope: string;
  loading: boolean;
};

function Piece({ p, no, focused, open, onToggle, picker, notAsked, data, home, scope, loading }: PieceProps) {
  const [more, setMore] = useState(false);
  const { item } = p;
  const ticked = p.options.flatMap(toPick).filter(picker.isOn).length;
  const shown = more ? p.options : p.options.slice(0, FIRST);
  const inWork = p.requests.length + p.loose.length;
  return (
    <li {...(focused ? { "data-focus": "" } : {})}>
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-11 w-full items-start gap-2 px-3 py-2 text-left hover:bg-[var(--color-ink-50)]">
        <ChevronRight className={cn("mt-0.5 size-4 shrink-0 text-[var(--color-ink-500)] transition-transform motion-reduce:transition-none", open && "rotate-90")} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium break-words text-[var(--color-ink-900)]">
            {no}. {item.description}
          </span>
          {!open && <span className={cn("block text-xs", p.done ? "text-[var(--color-ok)]" : "text-[var(--color-ink-500)]")}>{pieceLine(p, ticked)}</span>}
          {open && item.components.length > 0 && <span className="block text-xs text-[var(--color-ink-500)]">{item.components.join(" · ")}</span>}
        </span>
        <span className="shrink-0 pt-0.5 text-right text-xs text-[var(--color-ink-500)]">
          {item.qty !== null && <span className="block font-mono text-[var(--color-ink-700)]">{`${String(item.qty).replace(".", ",")} ${item.unit ?? "buc"}`}</span>}
          {item.kind === "equipment" && "echipament"}
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-1.5 px-3 pb-3">
          {inWork > 0 && (
            // A supplier asked on its site takes the whole row; the others fill the gaps it leaves.
            <CardGrid look="tiles" className="[grid-auto-flow:dense]">
              {p.requests.map((r) => (
                <li key={r.id} className={cn(r.channel === "web" && "col-span-full")}>
                  <DraftTile
                    draft={r}
                    pieceId={item.id}
                    home={home.get(r.id)}
                    scope={scope}
                    contact={{ name: r.provider, website: r.website, email: r.email }}
                    state={{ label: r.stateText, tone: SUPPLIER_TONE[r.state] }}
                    footer={<Standing r={r} piece={item} prices={p.prices.filter((x) => x.providerId === r.providerId)} deal={data} />}
                  />
                </li>
              ))}
              {p.loose.map((x) => (
                <li key={x.id}>
                  <StillTile>
                    <span className="text-sm font-medium break-words text-[var(--color-ink-900)]">{x.provider}</span>
                    <Price p={x} />
                    <AddPrice data={data} piece={item} supplier={{ id: x.providerId, name: x.provider }} />
                  </StillTile>
                </li>
              ))}
            </CardGrid>
          )}
          {p.options.length > 0 && (
            <>
              {inWork > 0 && <p className="mt-1 text-xs font-medium text-[var(--color-ink-500)]">De ales</p>}
              {notAsked.length > 1 && <PickAll picker={picker} options={notAsked} label="Toți" />}
              <CardGrid look="tiles">
                {shown.map((o) => (
                  <li key={o.key}>
                    <Option o={o} picker={picker} />
                  </li>
                ))}
              </CardGrid>
              {p.options.length > FIRST && (
                <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="min-h-8 self-start text-xs font-medium text-[var(--color-brand-700)] hover:underline">
                  {more ? "Mai puțini" : `Încă ${p.options.length - FIRST}`}
                </button>
              )}
            </>
          )}
          {!inWork && !p.options.length && <p className="text-xs text-[var(--color-ink-500)]">{loading ? "Se încarcă furnizorii…" : "Niciun furnizor încă."}</p>}
          {p.more > 0 && <span className="text-xs text-[var(--color-ink-500)]">Încă {p.more} în căutarea completă.</span>}
          <span className="flex flex-wrap items-center gap-2">
            <WebSearch p={p} data={data} />
            <AddPrice data={data} piece={item} />
          </span>
        </div>
      )}
    </li>
  );
}

/** "+ Preț": types one by hand; without `supplier`, from anyone. */
function AddPrice({ data, piece, supplier }: { data: BoardData; piece: BoardPiece["item"]; supplier?: { id: string; name: string } }) {
  const { typePrice } = useContext(CardActionsContext);
  if (!data.canAct || !typePrice) return null;
  return (
    <Button
      size="sm"
      variant="ghost"
      className="h-8 self-start px-2 text-xs"
      aria-label={`Scrie un preț pentru ${piece.description}${supplier ? ` de la ${supplier.name}` : ""}`}
      onClick={() => typePrice(data.dealId, { id: piece.id, name: piece.description }, supplier)}
    >
      <Plus className="size-3.5" aria-hidden />
      Preț
    </Button>
  );
}

/** Where the piece's web search is, and the button to search (again). */
function WebSearch({ p, data }: { p: BoardPiece; data: BoardData }) {
  const { ask, asking } = useContext(CardActionsContext);
  const s = p.search ? searchText(p.search) : null;
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-ink-500)]">
      {s?.busy ? (
        <span role="status" className="inline-flex items-center gap-2">
          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
          Pe web: {s.label}
        </span>
      ) : (
        data.canAct &&
        ask && (
          <Button size="sm" variant="ghost" className="h-8 px-2 text-xs" disabled={asking} onClick={() => ask(`Caută ${p.search ? "din nou " : ""}pe web furnizori pentru „${p.item.description}”.`, { dealId: data.dealId, needItemIds: [p.item.id] })}>
            <Search className="size-3.5" aria-hidden />
            {p.search ? "Caută din nou pe web" : "Caută pe web"}
          </Button>
        )
      )}
      {p.search?.status === "failed" && <span className="text-[var(--color-danger)]">{p.search.error ?? "Căutarea pe web n-a mers."}</span>}
      {p.search?.status === "done" && <span>Căutat {p.search.when}</span>}
    </span>
  );
}

function Option({ o, picker }: { o: BoardOption; picker: Picker }) {
  const body = (
    <>
      <ProviderContact name={o.name} website={o.website} email={o.email} verified={o.verified} />
      {o.find && <ReadPrice f={o.find} />}
    </>
  );
  const option = picker.options.find((x) => x.key === o.key);
  if (!option) return <StillTile note={o.note}>{body}</StillTile>;
  return (
    <PickTile picker={picker} option={option} name={o.name} tag={o.site ? "Site" : null}>
      {body}
      {o.note && <span className="mt-0.5 block text-xs text-[var(--color-ink-500)]">{o.note}</span>}
    </PickTile>
  );
}

function Price({ p }: { p: BoardPrice }) {
  return (
    <span className="text-xs text-[var(--color-ink-700)]">
      <span className="font-mono text-[var(--color-ink-900)]">{p.text}</span>
      {p.leadText && ` · ${p.leadText}`} · <span className={p.confirmed ? "text-[var(--color-ok)]" : "text-[var(--color-warn)]"}>{p.confirmed ? "confirmat" : "de verificat"}</span>
    </span>
  );
}

/** Under a request: when it left, its prices for the piece, and the next step. A supplier's site draws its own prices. */
function Standing({ r, piece, prices, deal }: { r: BoardRequest; piece: BoardPiece["item"]; prices: BoardPrice[]; deal: BoardData }) {
  const { ask, asking } = useContext(CardActionsContext);
  const next = NEXT_ASK[r.next];
  if (r.channel === "web") return null;
  const when = [r.sentText && `Trimisă ${r.sentText}`, r.deadlineText && `termen ${r.deadlineText}`].filter(Boolean).join(" · ");
  return (
    <>
      {canStillChange(r.status) && r.asksDetails && <span className="text-xs text-[var(--color-ink-500)]">Întreabă întâi ce detalii îi trebuie pentru ofertă</span>}
      {when && <span className="text-xs text-[var(--color-ink-500)]">{when}</span>}
      {prices.map((p) => (
        <Price key={p.id} p={p} />
      ))}
      {ask && next ? (
        <Button size="sm" variant="secondary" className="mt-auto h-8 self-start px-2.5 text-xs" disabled={asking} onClick={() => ask(next.ask(r.provider, deal.deal), { dealId: deal.dealId, rfqId: r.id })}>
          {next.label}
        </Button>
      ) : (
        (r.state === "late" || r.status === "unknown") && <span className="text-xs text-[var(--color-ink-700)]">{r.nextText}</span>
      )}
      <AddPrice data={deal} piece={piece} supplier={{ id: r.providerId, name: r.provider }} />
    </>
  );
}

/** Emails the owner sent by hand: which piece they were about isn't known. */
function SentByHand({ list }: { list: ByHand[] }) {
  return (
    <Folded label={`Trimise manual, fără piesă cunoscută (${list.length})`}>
      <CardGrid look="cells">
        {list.map((h) => (
          <li key={h.id} className="flex flex-col gap-1 px-3 py-2">
            <span className="flex items-start justify-between gap-2">
              <span className="min-w-0 text-sm font-medium break-words text-[var(--color-ink-900)]">{h.supplier}</span>
              <StatusPill tone="ok">Trimisă</StatusPill>
            </span>
            <span className="text-xs break-words text-[var(--color-ink-500)]">{[h.to, h.sentText].filter(Boolean).join(" · ")}</span>
            {h.subject && <span className="text-xs font-medium break-words text-[var(--color-ink-900)]">{h.subject}</span>}
            <span className="max-h-40 overflow-y-auto text-xs break-words whitespace-pre-wrap text-[var(--color-ink-700)]">{h.text ?? "Textul nu s-a citit încă."}</span>
          </li>
        ))}
      </CardGrid>
    </Folded>
  );
}
