import { useContext, useId, useState, type ReactNode } from "react";
import { Globe, Loader2, Search } from "lucide-react";
import { Button, CardGrid, ProviderContact, cn, StatusPill, type StatusTone, ProductPageButton, ProductPageLink } from "@agent-vali/ui";
import { CardActionsContext, type CardActions, type DraftView } from "./actions";
import { CardFrame, Folded, splitFocus } from "./cards";
import type { MatchData, OfferProgressData, ProgressCell, ProgressSupplier, WebFind, WebItemRow, WebResultsData, ClarifyData, SiteProductsData } from "./data";
import { DealAction, PreviewButton, ShowAll } from "./preview";
import { canStillChange, hasLeft, hostOf } from "./board-data";
import { DraftTile, homes, PickAll, PickBar, PickTile, statusOf, usePicker, type Picker, type PickOption } from "./picker";

const noLive = () => undefined;

const kindText = (k: string) => (k === "equipment" ? "echipament" : null);

/** The card's drafts with something to send, each once; a price looked up on a supplier's site has nothing. */
const toSend = (byPiece: DraftView[][], pieceIds: string[]) =>
  [...new Map(byPiece.flatMap((list, n) => list.filter((d) => canStillChange(d.status) && d.channel !== "web" && d.itemIds.includes(pieceIds[n]!))).map((d) => [d.id, d])).values()];

/** Still shown, nothing to tick: read only here, or asked before this card was live. */
export function StillTile({ children, note }: { children: ReactNode; note?: string | null }) {
  return (
    <div className="flex h-full flex-col gap-1 rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] px-2 py-2">
      {children}
      {note && <span className="text-xs text-[var(--color-ink-500)]">{note}</span>}
    </div>
  );
}

type MatchRow = MatchData["items"][number];
const asksOnSite = (m: MatchRow["matches"][number]) => m.site ?? m.channel === "Site";
const matchOption = (it: MatchRow, m: MatchRow["matches"][number]): PickOption => ({ key: `${it.id}|${m.providerId}`, who: m.providerId, site: asksOnSite(m), pick: { providerId: m.providerId, itemId: it.id } });

/** matchProvidersForDeal: suppliers from the list, grouped by piece; tick the ones to ask, their drafts show under them. */
export function ProviderMatchCard({ data }: { data: MatchData }) {
  const { prepare, useDrafts = noLive, ask, asking } = useContext(CardActionsContext);
  const scope = useId();
  const live = useDrafts(data.dealId);
  const only = data.total !== undefined && data.items.length < data.total;
  const covered = data.items.length - data.uncovered.length;
  // Per piece: the requests with it, and the ones that left without it to a supplier shown here.
  const drafts = data.items.map((it) => {
    const withIt = (live ?? []).filter((d) => d.itemIds.includes(it.id));
    const left = (live ?? []).filter((d) => hasLeft(d) && !withIt.some((w) => w.providerId === d.providerId) && it.matches.some((m) => m.providerId === d.providerId));
    return [...withIt, ...left];
  });
  const askedAt = (n: number, m: MatchRow["matches"][number]) => drafts[n]!.find((d) => d.providerId === m.providerId);
  const free = data.items.map((it, n) => it.matches.filter((m) => (live ? !askedAt(n, m) : !m.requested)));
  const options = data.items.map((it, n) => (prepare ? free[n]!.map((m) => matchOption(it, m)) : []));
  const picker = usePicker(data.dealId, options.flat());
  const home = homes(data.items.map((it, n) => ({ pieceId: it.id, name: it.description, drafts: drafts[n]! })));

  return (
    <CardFrame title={only && data.items.length === 1 ? `Furnizori din listă pentru ${data.items[0]!.description}` : "Furnizori din listă"} meta={only && data.items.length === 1 ? undefined : `${covered}/${data.items.length} piese`} action={<PreviewButton dealId={data.dealId} label="Cereri" />}>
      {data.items.length === 0 ? (
        <p className="px-3 py-3 text-sm text-[var(--color-ink-700)]">Oportunitatea nu are încă piese. Procesează nevoia întâi.</p>
      ) : (
        <>
          <ol className="divide-y divide-[var(--color-ink-100)]">
            {data.items.map((it, n) => {
              const mine = drafts[n]!;
              const open = free[n]!;
              const asked = live ? mine.length > 0 : it.requested.length > 0;
              return (
                <li key={it.id} className="flex flex-col gap-1.5 px-3 py-2">
                  <p className="flex items-baseline gap-2 text-sm font-medium text-[var(--color-ink-900)]">
                    <span className="min-w-0 flex-1">{it.description}</span>
                    {kindText(it.kind) && <span className="shrink-0 text-[11px] font-normal text-[var(--color-ink-500)]">{kindText(it.kind)}</span>}
                  </p>
                  {!live && it.requested.length > 0 && (
                    <p className="text-xs text-[var(--color-ink-500)]">
                      Pe cereri: {it.requested.map((r) => `${r.provider} (${statusOf(r.status).label.toLowerCase()})`).join(", ")}
                    </p>
                  )}
                  {mine.length > 0 && (
                    // A supplier asked on its site takes the whole row; the others fill the gaps it leaves.
                    <CardGrid look="tiles" className="[grid-auto-flow:dense]">
                      {mine.map((d) => (
                        <li key={d.id} className={cn(d.channel === "web" && "col-span-full")}>
                          <DraftTile draft={d} pieceId={it.id} home={home.get(d.id)} scope={scope} contact={{ name: d.provider, website: d.website, email: d.email }} />
                        </li>
                      ))}
                    </CardGrid>
                  )}
                  {data.items.length > 1 && options[n]!.length > 1 && <PickAll picker={picker} options={options[n]!} label="Toți" />}
                  {open.length > 0 ? (
                    // Suppliers of the item's kind first; the ones that sell only the other kind after a label.
                    [open.filter((m) => m.fit !== "other"), open.filter((m) => m.fit === "other")].map((list, k) => {
                      if (!list.length) return null;
                      return (
                        <div key={k} className="flex flex-col gap-1">
                          {k === 1 && (
                            <p className="mt-1 text-[11px] font-medium text-[var(--color-ink-500)]">
                              {!it.matches.some((m) => m.fit !== "other") ? `Niciun furnizor de ${it.kind === "equipment" ? "echipamente" : "piese"} potrivit. Vând doar ${it.kind === "equipment" ? "piese" : "echipamente"}:` : `Alții, vând doar ${it.kind === "equipment" ? "piese" : "echipamente"}:`}
                            </p>
                          )}
                          <CardGrid look="tiles">
                            {list.map((m) => {
                              const body = <ProviderContact name={m.name} website={m.website} email={m.email} />;
                              return (
                                <li key={m.providerId}>
                                  {prepare ? (
                                    <PickTile picker={picker} option={matchOption(it, m)} name={m.name} tag={asksOnSite(m) ? "Site" : null}>{body}</PickTile>
                                  ) : (
                                    <StillTile>{body}</StillTile>
                                  )}
                                </li>
                              );
                            })}
                          </CardGrid>
                        </div>
                      );
                    })
                  ) : (
                    !asked && (
                      <p className="flex items-center gap-2 text-xs text-[var(--color-warn)]">
                        <span className="flex-1">Niciun furnizor potrivit în listă.</span>
                        {ask && (
                          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={asking} onClick={() => ask(`Caută pe web furnizori pentru „${it.description}”.`, { dealId: data.dealId, needItemIds: [it.id] })}>
                            <Globe className="size-3.5" aria-hidden />
                            Caută pe web
                          </Button>
                        )}
                      </p>
                    )
                  )}
                </li>
              );
            })}
          </ol>
          {only && ask && <ShowAll all={false} total={data.total!} disabled={asking} onClick={() => ask("Arată furnizorii din listă pentru toate piesele.", { dealId: data.dealId })} />}
          <PickBar picker={picker} dealId={data.dealId} drafts={toSend(drafts, data.items.map((i) => i.id))}>
            {ask && (
              <button
                type="button"
                className="min-h-8 text-left text-xs text-[var(--color-ink-500)] underline-offset-2 hover:underline disabled:opacity-50"
                disabled={asking}
                onClick={() => ask("Nu știu pe care să-l aleg. Ajută-mă să cer ofertă de la fiecare și apoi să le compar.", { dealId: data.dealId, ...(only ? { needItemIds: data.items.map((i) => i.id) } : {}) })}
              >
                Nu știu pe care să-l aleg
              </button>
            )}
          </PickBar>
        </>
      )}
    </CardFrame>
  );
}

export function searchText(s: WebItemRow["search"]): { label: string; tone: StatusTone; busy: boolean } {
  if (!s) return { label: "Necăutată", tone: "neutral", busy: false };
  if (s.status === "queued") return { label: s.position ? `În coadă, locul ${s.position}` : "În coadă", tone: "neutral", busy: true };
  if (s.status === "running") return { label: `Caut ${s.countriesDone}/${s.countries} țări`, tone: "warn", busy: true };
  if (s.status === "failed") return { label: "N-a mers", tone: "danger", busy: false };
  if (s.status === "cancelled") return { label: "Anulată", tone: "neutral", busy: false };
  return { label: "Gata", tone: "ok", busy: false };
}

/** The find's request: by its supplier in Furnizori, or by its site when it got there another way. */
const draftOf = (f: WebFind, pieceId: string, live: DraftView[]) => {
  const theirs = live.filter((d) => d.providerId === f.providerId || (!!d.website && hostOf(d.website) === hostOf(f.host)));
  // Asked on its site and by email: the email is the one to read.
  const withIt = theirs.filter((d) => d.itemIds.includes(pieceId));
  return withIt.find((d) => d.text) ?? withIt[0] ?? theirs.find(hasLeft);
};
const findOnSite = (f: WebFind) => f.site ?? (!f.emails.length && !f.phones.length);
const findOption = (f: WebFind): PickOption => ({ key: f.id, who: hostOf(f.host) || f.id, site: findOnSite(f), pick: { resultId: f.id } });

type Finds = { drafts: Map<string, DraftView>; home: ReturnType<typeof homes>; picker: Picker; canPick: boolean; scope: string };

/** What the web search read on the supplier's page, and the page: nothing more was searched for it. */
export function ReadPrice({ f }: { f: WebFind }) {
  // Older cards have only the price's page.
  const page = f.page ?? f.price?.url;
  return (
    <>
      {f.price ? (
        <span title="Prețul de pe pagina găsită; verifică dacă e produsul cerut" className="mt-0.5 block text-xs text-[var(--color-ink-700)]">
          <ProductPageLink page={page}>
            Pe site: <span className="font-mono text-[var(--color-ink-900)]">{f.price.text}</span>
          </ProductPageLink>
        </span>
      ) : (
        f.priceHidden && <span className="mt-0.5 block text-xs text-[var(--color-ink-500)]">Pe site: preț {f.priceHidden}</span>
      )}
      <ProductPageButton page={page} name={`produsul la ${f.name}`} className="mt-1 self-start" />
    </>
  );
}

function WebFindTile({ f, pieceId, finds }: { f: WebFind; pieceId: string; finds: Finds }) {
  const contact = { name: f.name, website: f.website, email: f.emails[0], verified: f.verified };
  const draft = finds.drafts.get(f.id);
  if (draft) return <DraftTile draft={draft} pieceId={pieceId} home={finds.home.get(draft.id)} scope={finds.scope} contact={contact}>{draft.channel !== "web" && <ReadPrice f={f} />}</DraftTile>;
  if (f.inRequests || !finds.canPick) return <StillTile note={f.inRequests ? "Pe cereri" : null}><ProviderContact {...contact} /><ReadPrice f={f} /></StillTile>;
  return (
    <PickTile picker={finds.picker} option={findOption(f)} name={f.name} tag={findOnSite(f) ? "Site" : null}>
      <ProviderContact {...contact} />
      <ReadPrice f={f} />
    </PickTile>
  );
}

/** One piece: where its search is, what it found, and the button to search (again). */
function WebItem({ it, dealId, canAct, named, finds }: { it: WebItemRow; dealId: string; canAct: boolean; named: boolean; finds: Finds }) {
  const { ask, asking } = useContext(CardActionsContext);
  const s = searchText(it.search);
  const options = finds.picker.options.filter((o) => it.results.some((f) => f.id === o.key));
  return (
    <li className="flex flex-col gap-1.5 px-3 py-2">
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 text-sm font-medium text-[var(--color-ink-900)]">{named ? it.item : it.search && !s.busy ? <span className="text-xs font-normal text-[var(--color-ink-500)]">Căutat {it.search.when}</span> : null}</span>
        {s.busy && <Loader2 className="size-3.5 shrink-0 animate-spin text-[var(--color-ink-500)] motion-reduce:animate-none" aria-hidden />}
        <StatusPill tone={s.tone}>{s.label}</StatusPill>
      </span>
      {it.search?.status === "failed" && it.search.error && <span className="text-xs text-[var(--color-danger)]">{it.search.error}</span>}
      {named && options.length > 1 && <PickAll picker={finds.picker} options={options} label="Toți" />}
      {it.results.length > 0 ? (
        <CardGrid look="tiles" className="[grid-auto-flow:dense]">
          {it.results.map((f) => <li key={f.id} className={cn(finds.drafts.get(f.id)?.channel === "web" && "col-span-full")}><WebFindTile f={f} pieceId={it.needItemId} finds={finds} /></li>)}
        </CardGrid>
      ) : (
        !s.busy && it.search?.status === "done" && <span className="text-xs text-[var(--color-ink-500)]">Niciun furnizor găsit.</span>
      )}
      {!s.busy && canAct && ask && (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 self-start px-2 text-xs"
          disabled={asking}
          onClick={() => ask(`Caută ${it.search ? "din nou " : ""}pe web furnizori pentru „${it.item}”.`, { dealId, needItemIds: [it.needItemId] })}
        >
          <Search className="size-3.5" aria-hidden />
          {it.search ? "Caută din nou" : "Caută pe web"}
        </Button>
      )}
      {it.more > 0 && <span className="text-[11px] text-[var(--color-ink-500)]">Încă {it.more} în căutarea completă.</span>}
    </li>
  );
}

/** getWebSearchResults: suppliers found on the web, per piece; live while the searches run. */
export function WebFindsCard({ data }: { data: WebResultsData }) {
  const actions = useContext(CardActionsContext);
  const useLive = actions.useWebResults ?? noLive;
  const [all, setAll] = useState(false);
  const asked = data.items.map((i) => i.needItemId);
  const narrowed = data.total !== undefined && asked.length < data.total;
  // No ids = every piece. Until those load, the ones asked for stay.
  const [before, setBefore] = useState(data);
  const live = useLive(data.dealId, all ? [] : asked);
  if (live && live !== before) setBefore(live);
  const d = live ?? before;
  const useDrafts = actions.useDrafts ?? noLive;
  const requests = useDrafts(data.dealId);
  const scope = useId();
  const canPick = d.canAct && !!actions.prepare;
  const drafts = new Map<string, DraftView>();
  for (const i of d.items) for (const f of i.results) {
    const draft = draftOf(f, i.needItemId, requests ?? []);
    if (draft) drafts.set(f.id, draft);
  }
  const picker = usePicker(data.dealId, canPick ? d.items.flatMap((i) => i.results.filter((f) => !f.inRequests && !drafts.has(f.id)).map(findOption)) : []);
  const found = d.items.reduce((n, i) => n + i.results.length + i.more, 0);
  const running = d.items.some((i) => searchText(i.search).busy);
  const suppliers = `${found} ${found === 1 ? "furnizor" : "furnizori"}`;
  // What is being worked on first; the pieces never searched only as a folded list.
  const rank = (i: WebItemRow) => (searchText(i.search).busy ? 0 : i.results.length ? 1 : 2);
  const searched = d.items.filter((i) => i.search).sort((a, b) => rank(a) - rank(b));
  const never = d.items.filter((i) => !i.search);
  const one = d.items.length === 1 ? d.items[0]! : null;
  // In the order they are drawn, so a request's text is under the first piece the user sees.
  const pieces = [...searched, ...never].map((i) => ({ pieceId: i.needItemId, name: i.item, drafts: i.results.flatMap((f) => drafts.get(f.id) ?? []) }));
  const finds: Finds = { drafts, home: homes(pieces), picker, canPick, scope };
  const row = (it: WebItemRow) => <WebItem key={it.needItemId} it={it} dealId={d.dealId} canAct={d.canAct} named={!one} finds={finds} />;
  return (
    <CardFrame
      title={one ? `Furnizori găsiți pe web pentru ${one.item}` : "Furnizori găsiți pe web"}
      meta={running ? `${suppliers} până acum` : suppliers}
      action={<PreviewButton dealId={d.dealId} label="Cereri" />}
    >
      {(searched.length > 0 || one) && <ol className="divide-y divide-[var(--color-ink-100)]">{(one ? [one] : searched).map(row)}</ol>}
      {!one && never.length > 0 && (searched.length > 0 ? (
        <Folded label={never.length === 1 ? "O piesă necăutată" : `${never.length} piese necăutate`}>
          <ol className="divide-y divide-[var(--color-ink-100)] border-t border-[var(--color-ink-100)]">{never.map(row)}</ol>
        </Folded>
      ) : (
        <ol className="divide-y divide-[var(--color-ink-100)]">{never.map(row)}</ol>
      ))}
      {narrowed && actions.useWebResults && <ShowAll all={all} total={data.total!} onClick={() => setAll(!all)} />}
      {running && <p className={cn("border-t border-[var(--color-ink-100)] px-3 py-2 text-xs text-[var(--color-ink-500)]")}>Caut pe Google în fiecare țară și verific fiecare furnizor pe site-ul lui; lista se completează singură.</p>}
      <PickBar picker={picker} dealId={d.dealId} drafts={toSend(pieces.map((p) => p.drafts), pieces.map((p) => p.pieceId))} />
    </CardFrame>
  );
}

const CELL_STYLE: Record<ProgressCell["state"], string> = {
  priced: "bg-[var(--color-ok)] text-white",
  to_check: "bg-[var(--color-warn)] text-white",
  late: "bg-[var(--color-danger)] text-white",
  waiting: "bg-[var(--color-ink-100)] text-[var(--color-ink-700)]",
  draft: "border border-dashed border-[var(--color-ink-300)] text-[var(--color-ink-500)]",
  declined: "bg-[var(--color-ink-50)] text-[var(--color-ink-500)] line-through",
  details: "border border-[var(--color-warn)] bg-[var(--color-warn-tint)] text-[var(--color-ink-900)]",
};
export const SUPPLIER_TONE: Record<ProgressSupplier["state"], StatusTone> = {
  site: "neutral",
  draft: "neutral",
  failed: "danger",
  waiting: "neutral",
  late: "danger",
  to_check: "warn",
  partial: "ok",
  done: "ok",
  declined: "neutral",
  needs_details: "warn",
  offer_to_send: "warn",
};

/** Next steps that are one sentence to the assistant. */
export const NEXT_ASK: Partial<Record<ProgressSupplier["next"], { label: string; ask: (provider: string, deal: string) => string }>> = {
  remind: { label: "Trimite reamintire", ask: (p, d) => `Trimite o reamintire lui ${p} pentru ${d}.` },
  review: { label: "Verifică prețul", ask: (p, d) => `Arată-mi prețul propus de ${p} la ${d}, să-l verific.` },
  fill_details: { label: "Completează detaliile", ask: (p, d) => `Ce detalii îi trebuie lui ${p} pentru ofertă la ${d}?` },
  send_offer_request: { label: "Vezi cererea de ofertă", ask: (p, d) => `Arată-mi cererea de ofertă pregătită pentru ${p} la ${d}.` },
};

/** getOfferProgress: suppliers × pieces, the state of each, and one next step per supplier. */
export function OfferProgressCard({ data }: { data: OfferProgressData }) {
  const { ask, asking } = useContext(CardActionsContext);
  const { first, rest } = splitFocus(data.suppliers, data.focus, (p, id) => p.rfqId === id);
  const s = data.summary;
  const num = new Map(data.items.map((it, i) => [it.id, i + 1]));
  const name = new Map(data.items.map((it) => [it.id, it.description]));
  const action = (p: ProgressSupplier) => {
    if (!ask) return null;
    const next = NEXT_ASK[p.next];
    if (!next) return null;
    return (
      <Button size="sm" variant="secondary" className="h-7 shrink-0 px-2 text-xs" disabled={asking} onClick={() => ask(next.ask(p.provider, data.deal), { dealId: data.dealId, rfqId: p.rfqId })}>
        {next.label}
      </Button>
    );
  };
  const drafts = data.suppliers.some((p) => p.state === "draft" || p.state === "failed");
  return (
    <CardFrame title="Ofertele furnizorilor" meta={`${s.done}/${s.asked} au răspuns · ${s.pricedItems}/${s.items} poziții cu preț`} action={drafts ? <PreviewButton dealId={data.dealId} label="Cereri" /> : undefined}>
      {data.suppliers.length === 0 ? (
        <p className="px-3 py-3 text-sm text-[var(--color-ink-700)]">Nu e niciun furnizor pe cereri încă. Alege furnizorii întâi.</p>
      ) : (
        <>
          <ol className="flex flex-wrap gap-x-3 gap-y-0.5 border-b border-[var(--color-ink-100)] px-3 py-2 text-[11px] text-[var(--color-ink-500)]">
            {data.items.map((it, i) => (
              <li key={it.id} className="max-w-full truncate">
                <span className="font-mono text-[var(--color-ink-700)]">{i + 1}</span> {it.description}
              </li>
            ))}
          </ol>
          <CardGrid look="cells">
            {[...first, ...rest].map((p) => (
              <li key={p.rfqId} className={cn("flex flex-col gap-1.5 px-3 py-2", first.includes(p) && rest.length > 0 && "bg-[var(--color-brand-50)]")}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span title={p.provider} className="line-clamp-2 min-w-0 flex-1 basis-32 text-sm font-medium break-words text-[var(--color-ink-900)]">{p.provider}</span>
                  <span className="shrink-0 text-[11px] text-[var(--color-ink-500)]">{p.channel}</span>
                  <StatusPill tone={SUPPLIER_TONE[p.state]}>{p.stateText}</StatusPill>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {p.cells.map((c) => (
                    <span
                      key={c.itemId}
                      title={`${name.get(c.itemId) ?? "piesă"}: ${c.text}`}
                      className={cn("inline-flex size-6 items-center justify-center rounded-[var(--radius-sm)] font-mono text-[11px]", CELL_STYLE[c.state])}
                    >
                      {num.get(c.itemId) ?? "·"}
                    </span>
                  ))}
                </div>
                <div className="mt-auto flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 basis-32 text-xs text-[var(--color-ink-700)]">
                    {p.nextText}
                    {p.deadlineText && (p.state === "waiting" || p.state === "late") ? ` · termen ${p.deadlineText}` : ""}
                  </span>
                  {action(p)}
                </div>
              </li>
            ))}
          </CardGrid>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--color-ink-100)] px-3 py-2">
            <span className="flex flex-1 flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--color-ink-500)]">
              {(["priced", "to_check", "waiting", "late", "details", "declined"] as const).map((k) => (
                <span key={k} className="inline-flex items-center gap-1">
                  <span className={cn("inline-block size-2.5 rounded-sm", CELL_STYLE[k])} aria-hidden />
                  {{ priced: "are preț", to_check: "de verificat", waiting: "așteaptă", late: "întârzie", details: "cere detalii", declined: "nu oferă" }[k]}
                </span>
              ))}
            </span>
            {data.canCompare && ask && (
              <Button size="sm" variant={data.allIn ? "primary" : "secondary"} className="h-8 px-2.5 text-xs" disabled={asking} onClick={() => ask(`Compară ofertele pentru ${data.deal}.`, { dealId: data.dealId })}>
                {data.allIn ? "Compară ofertele" : "Compară ce a venit până acum"}
              </Button>
            )}
          </div>
        </>
      )}
    </CardFrame>
  );
}
