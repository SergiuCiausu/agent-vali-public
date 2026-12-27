import { useContext } from "react";
import { ArrowUpRight, CheckCircle2, Search } from "lucide-react";
import { Button, CardGrid, cn, StatusPill, type StatusTone, ProductPageButton } from "@agent-vali/ui";
import { AppLink, CardFrame, Folded, linkAction, splitFocus } from "./cards";
import { siteStatus, type DealNeed, type DealSearchView, type ItemSearchView, type NeedRequestView } from "./need-data";
import { CardActionsContext } from "./actions";
import { DealAction } from "./preview";
import { NeedDetails } from "./need-details";
import { scopeOptions } from "@agent-vali/core/item_scope";

const empty = (text: string) => <p className="px-3 py-3 text-sm text-[var(--color-ink-700)]">{text}</p>;

const REQUEST_TONE: Record<string, StatusTone> = {
  draft: "neutral", sending: "warn", sent: "ok", unknown: "warn", failed: "danger", answered: "ok", declined: "neutral", no_reply: "neutral",
};
const REQUEST_TEXT: Record<string, string> = {
  draft: "Ciornă", sending: "Se trimite…", sent: "Trimisă", unknown: "Neclar dacă a plecat", failed: "Netrimisă", answered: "A răspuns", declined: "A refuzat", no_reply: "Fără răspuns",
};
const SEARCH_TONE: Record<string, StatusTone> = { queued: "neutral", running: "warn", done: "ok", failed: "danger", cancelled: "neutral" };

/** In the web app's chat: "Previzualizează" (the requests, over the chat). Elsewhere: the deal page. */
const openDeal = (dealId: string) => (
  <DealAction dealId={dealId}>
    <AppLink path={`/deals/${dealId}`} className={linkAction}>
      Deschide <ArrowUpRight className="size-3" aria-hidden />
    </AppLink>
  </DealAction>
);

/** getDealNeed: pieces and equipment, then one line per supplier request. */
export function NeedCard({ data }: { data: DealNeed }) {
  const { editNeed } = useContext(CardActionsContext);
  // After a change to one request: that one open, the rest of the opportunity folded.
  const { first, rest } = splitFocus(data.requests, data.focus, (r, id) => r.id === id);
  const one = first.length > 0;
  const pieces = data.items.filter((i) => i.kind === "piece").length;
  const equipment = data.items.length - pieces;
  const meta = [pieces ? `${pieces} ${pieces === 1 ? "piesă" : "piese"}` : null, equipment ? `${equipment} ${equipment === 1 ? "echipament" : "echipamente"}` : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <CardFrame title="Ce se cere furnizorilor" meta={meta || undefined} action={
        <span className="flex items-center gap-3">
          {editNeed && (
            <button type="button" className={linkAction} onClick={() => editNeed(data.dealId)}>
              Modifică
            </button>
          )}
          {openDeal(data.dealId)}
        </span>
      }>
      {one && <Requests dealId={data.dealId} list={first} />}
      {one && rest.length > 0 && (
        <Folded label={rest.length === 1 ? "Încă o cerere" : `Celelalte cereri (${rest.length})`}>
          <Requests dealId={data.dealId} list={rest} />
        </Folded>
      )}
      {one ? (
        <Folded label={`Piesele oportunității (${data.items.length})`}>
          <Pieces data={data} />
        </Folded>
      ) : (
        <Pieces data={data} />
      )}
      {!one && data.requests.length > 0 && (
        <>
          <h4 className="border-t border-[var(--color-ink-100)] px-3 pt-2 text-xs font-semibold text-[var(--color-ink-900)]">
            Cereri de ofertă <span className="font-mono font-normal text-[var(--color-ink-500)]">{data.requests.length}</span>
          </h4>
          <Requests dealId={data.dealId} list={data.requests} />
        </>
      )}
    </CardFrame>
  );
}

/** The pieces, the ones without a supplier, and the client's questions. */
function Pieces({ data }: { data: DealNeed }) {
  return (
    <>
      {data.items.length === 0 ? (
        empty(data.split?.status === "running" ? "Se împarte nevoia în piese…" : (data.split?.error ?? "Nicio piesă încă: nevoia nu e procesată."))
      ) : (
        <CardGrid look="cells">
          {data.items.map((i) => (
            <li key={i.id} className="flex flex-col gap-0.5 px-3 py-2">
              <span className="flex items-baseline gap-2">
                <span
                  className={cn(
                    "shrink-0 rounded-[var(--radius-sm)] px-1.5 py-0.5 text-[11px] font-medium",
                    i.kind === "equipment" ? "bg-[var(--color-brand-50)] text-[var(--color-brand-700)]" : "bg-[var(--color-ink-100)] text-[var(--color-ink-700)]",
                  )}
                >
                  {i.kindText}
                </span>
                <span className="min-w-0 text-sm break-words text-[var(--color-ink-900)]">{i.description}</span>
                {i.qty !== null && <span className="ml-auto shrink-0 font-mono text-xs text-[var(--color-ink-700)]">{`${String(i.qty).replace(".", ",")} ${i.unit ?? "buc"}`}</span>}
              </span>
              {i.components.length > 0 && <span className="text-xs text-[var(--color-ink-500)]">{i.components.join(" · ")}</span>}
            </li>
          ))}
        </CardGrid>
      )}
      {data.uncovered.length > 0 && (
        <p className="border-t border-[var(--color-ink-100)] bg-[var(--color-warn-tint)] px-3 py-2 text-xs text-[var(--color-ink-900)]">
          Fără furnizor: {data.uncovered.map((u) => u.description).join(", ")}
        </p>
      )}
      {!data.locked && <Unsure dealId={data.dealId} list={data.unsure} />}
      <NeedDetails dealId={data.dealId} list={data.details} legacy={data.split?.questions} />
    </>
  );
}

/** Groups that may be one equipment or separate products: the same answers as the askItemScope card. */
export function Unsure({ dealId, list }: { dealId: string; list?: DealNeed["unsure"] }) {
  const { ask, asking } = useContext(CardActionsContext);
  if (!list?.length) return null;
  return (
    <ul className="flex flex-col border-t border-[var(--color-ink-100)] bg-[var(--color-warn-tint)]">
      {list.map((g) => (
        <li key={g.itemIds.join(",")} className="flex flex-col gap-1.5 px-3 py-2">
          <span className="text-xs text-[var(--color-ink-900)]">
            <span className="font-medium">De lămurit: {g.name}, întreg sau separat?</span> {g.why}
          </span>
          <span className="text-xs text-[var(--color-ink-700)]">{g.items.join(" · ")}</span>
          {ask && (
            <span className="flex flex-wrap gap-1.5">
              {scopeOptions(g.name).map((o) => (
                <Button key={o.scope} size="sm" variant={o.scope === "ask_client" ? "ghost" : "secondary"} className="h-8 px-2.5 text-xs" disabled={asking} onClick={() => ask(o.ask, { dealId, needItemIds: g.itemIds })}>
                  {o.label}
                </Button>
              ))}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Requests({ dealId, list }: { dealId: string; list: NeedRequestView[] }) {
  const { ask, asking } = useContext(CardActionsContext);
  const lookups = list.filter((r) => r.channel === "web" && r.catalog && (r.status === "draft" || r.status === "failed"));
  return (
    <>
      {ask && lookups.length > 1 && (
        <div className="px-3 py-2">
          <Button size="sm" variant="secondary" className="h-8 px-2.5 text-xs" disabled={asking} onClick={() => ask(`Caută prețurile pe site la toți furnizorii de pe site: ${lookups.map((r) => r.provider.name).join(", ")}.`, { dealId })}>
            <Search className="size-3.5" aria-hidden />
            Caută prețurile pe toate cele {lookups.length} site-uri
          </Button>
        </div>
      )}
          <CardGrid look="cells">
            {list.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 px-3 py-2">
                <span className="flex items-baseline justify-between gap-2">
                  <span title={r.provider.name} className="line-clamp-2 min-w-0 text-sm break-words text-[var(--color-ink-900)]">{r.provider.name}</span>
                  <span className="shrink-0 text-xs text-[var(--color-ink-500)]">{r.channelText}</span>
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <StatusPill tone={REQUEST_TONE[r.status] ?? "neutral"}>{siteStatus(r) ?? REQUEST_TEXT[r.status] ?? r.status}</StatusPill>
                  {r.sentText && <span className="font-mono text-xs text-[var(--color-ink-500)]">{r.sentText}</span>}
                  <span title={r.itemNames.join(", ")} className="min-w-0 truncate text-xs text-[var(--color-ink-500)]">{r.itemNames.join(", ")}</span>
                </span>
                {r.pieces?.some((p) => (r.channel === "web" && p.price) || p.found) && (
                  <ul className="flex flex-col gap-0.5 text-xs text-[var(--color-ink-700)]">
                    {r.pieces.filter((p) => r.channel === "web" || p.found).map((p) => (
                      <li key={p.needItemId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <span title={p.name} className="min-w-0 flex-1 truncate">{p.name}</span>
                        <ProductPageButton page={p.found && (p.found.page ?? p.found.url)} name={p.found?.title ?? p.name} />
                        <span className={cn("shrink-0", p.price?.state === "priced" && "text-[var(--color-ok)]")}>
                          {p.price?.priceText && <span className="font-mono text-[var(--color-ink-900)]">{p.price.priceText} · </span>}
                          {p.price?.text}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {/* Older cards saved an email text for "Site" too; it never leaves. */}
                {r.bodyPreview && r.channel !== "web" && (r.status === "draft" || r.status === "failed") && (
                  <span className="rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] px-2 py-1.5 text-xs whitespace-pre-wrap text-[var(--color-ink-700)]">{r.bodyPreview}</span>
                )}
                {r.ask === "details" && (r.status === "draft" || r.status === "failed") && <span className="text-xs text-[var(--color-ink-500)]">Întreabă întâi ce detalii îi trebuie pentru ofertă</span>}
                {r.error && <span className="text-xs text-[var(--color-danger)]">{r.error}</span>}
                {ask && r.catalog && (r.status === "draft" || r.status === "failed") && (
                  <Button size="sm" variant="secondary" className="h-8 self-start px-2.5 text-xs" disabled={asking} onClick={() => ask(`${r.channel === "web" ? "Caută prețurile pe" : "Caută pe"} ${r.catalog} ${r.channel === "web" ? "pentru " : ""}piesele din cererea către ${r.provider.name}.`, { dealId, rfqId: r.id })}>
                    <Search className="size-3.5" aria-hidden />
                    {r.channel === "web" ? `Caută prețurile pe ${r.catalog}` : `Caută pe ${r.catalog}`}
                  </Button>
                )}
              </li>
            ))}
          </CardGrid>
    </>
  );
}

/** getProviderSearch for the whole deal: the batch, then each item's last search. */
export function DealSearchCard({ data }: { data: DealSearchView }) {
  const b = data.batch;
  return (
    <CardFrame title="Furnizori pe web" meta={b ? `${b.done}/${b.total} gata` : undefined} action={openDeal(data.dealId)}>
      {b && (
        <p className="border-b border-[var(--color-ink-100)] px-3 py-2 text-xs text-[var(--color-ink-700)]">
          {[b.running ? `${b.running} rulează` : null, b.queued ? `${b.queued} în coadă` : null, b.failed ? `${b.failed} n-au mers` : null, `${b.found} furnizori găsiți`]
            .filter(Boolean)
            .join(" · ")}
          {` · ${b.scopeText} · pornită ${b.startedText}`}
        </p>
      )}
      {data.items.length === 0 ? (
        empty("Nicio poziție.")
      ) : (
        <CardGrid look="cells">
          {data.items.map((i) => (
            <li key={i.needItemId} className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 px-3 py-1.5">
              <span title={i.description} className="line-clamp-2 min-w-0 flex-1 basis-40 text-sm break-words text-[var(--color-ink-900)]">{i.description}</span>
              {i.search ? (
                <StatusPill tone={SEARCH_TONE[i.search.status] ?? "neutral"}>
                  {i.search.status === "done" ? `${i.search.kept} găsiți` : i.search.position ? `${i.search.statusText}, locul ${i.search.position}` : i.search.statusText}
                </StatusPill>
              ) : (
                <span className="shrink-0 text-xs text-[var(--color-ink-500)]">necăutată</span>
              )}
            </li>
          ))}
        </CardGrid>
      )}
      <p className="px-3 pb-2 text-xs text-[var(--color-ink-500)]">Cel mult {data.parallel} căutări rulează odată.</p>
    </CardFrame>
  );
}

/** getProviderSearch for one item: the suppliers found. */
export function ItemSearchCard({ data }: { data: ItemSearchView }) {
  return (
    <CardFrame title={data.description} meta={data.statusText} action={openDeal(data.dealId)}>
      {data.results.length === 0 ? (
        empty(data.status === "done" ? "Niciun furnizor găsit." : "Încă nu sunt rezultate.")
      ) : (
        <CardGrid look="cells">
          {data.results.slice(0, 8).map((r) => (
            <li key={r.resultId} className="flex flex-col gap-0.5 px-3 py-2">
              <span className="flex items-baseline justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1">
                  {r.verified && <CheckCircle2 className="size-3 shrink-0 text-[var(--color-ok)]" aria-label="verificat pe site" />}
                  {r.website ? (
                    <a href={r.website} target="_blank" rel="noreferrer" title={r.name} className="line-clamp-2 min-w-0 text-sm font-medium break-words text-[var(--color-ink-900)] hover:underline">
                      {r.name}
                    </a>
                  ) : (
                    <span title={r.name} className="line-clamp-2 min-w-0 text-sm font-medium break-words text-[var(--color-ink-900)]">{r.name}</span>
                  )}
                </span>
                <span className="shrink-0 text-xs text-[var(--color-ink-500)]">{r.countryName}</span>
              </span>
              <span className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--color-ink-700)]">
                {r.emails[0] && <span title={r.emails[0]} className="max-w-full truncate">{r.emails[0]}</span>}
                {r.existing && <span className="min-w-0 break-words text-[var(--color-ink-500)]">În Furnizori: {r.existing}</span>}
                {r.inRequests && <StatusPill tone="ok">La cereri</StatusPill>}
              </span>
              {r.why && <span className="line-clamp-2 text-xs text-[var(--color-ink-500)]">{r.why}</span>}
            </li>
          ))}
        </CardGrid>
      )}
      <p className="px-3 pb-2 text-xs text-[var(--color-ink-500)]">
        {data.countries.map((c) => `${c.name}: ${c.kept}`).join(" · ")} · pornită {data.startedText}
      </p>
    </CardFrame>
  );
}
