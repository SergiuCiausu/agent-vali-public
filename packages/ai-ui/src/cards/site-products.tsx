import { useContext, useState } from "react";
import { Check, Loader2, Search } from "lucide-react";
import { Button, CardGrid, cn, ProductPageButton, ProductPageLink } from "@agent-vali/ui";
import { CardFrame } from "./cards";
import { CardActionsContext, type SitePrice } from "./actions";
import { DealAction, ShowAll } from "./preview";
import type { SitePiece, SiteProductsData } from "./data";

const FIRST = 5;
const noLive = () => undefined;

/**
 * One piece searched in a supplier's own catalog: the button, the progress,
 * the products found and "Folosește produsul". Used on the deal page and in the
 * chat card; without `onSearch` / `onPick` it only shows what was found.
 */
export function SitePieceSearch({ piece, catalog, onSearch, onCareful, onPick }: {
  piece: SitePiece;
  catalog: string;
  onSearch?: (query?: string) => Promise<void>;
  /** "Caută mai atent", for sites without a catalog the app knows: Claude reads the pages, within its daily budget. */
  onCareful?: () => Promise<void>;
  onPick?: (code: string) => Promise<void>;
}) {
  const [words, setWords] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const s = piece.search;
  const searching = s?.status === "queued" || s?.status === "running";
  const shown = s ? (all ? s.results : s.results.slice(0, FIRST)) : [];

  async function act(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      if (key === "search") setWords(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nu a mers. Încearcă din nou.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {searching && (
        <p role="status" className="flex items-center gap-2 text-xs text-[var(--color-ink-700)]">
          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
          {s!.status === "queued" ? `La rând: ${catalog} se caută pe rând, câte o piesă…` : `Caut pe ${catalog}… ${onCareful ? "(până la 3 minute)" : "(cel mult un minut și ceva)"}`}
        </p>
      )}
      {s && !searching && (
        <p className="text-xs text-[var(--color-ink-500)]">
          {s.results.length ? `${s.found} ${s.found === 1 ? "produs găsit" : "produse găsite"}` : s.error ? null : "Niciun produs găsit. Încearcă alte cuvinte."}
          {s.searched.length > 0 && ` · căutat: ${s.searched.map((w) => `„${w}”`).join(", ")}`}
          {s.note && ` · ${s.note}`}
          {s.whenText && ` · ${s.whenText}`}
        </p>
      )}
      {s?.error && <p role="alert" className="text-xs text-[var(--color-danger)]">{s.error}</p>}
      {shown.length > 0 && (
        <CardGrid look="cells" className="rounded-[var(--radius-sm)] bg-[var(--color-surface)]">
          {shown.map((r) => (
            <li key={r.code} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1.5">
              <span className="flex min-w-0 flex-1 basis-48 flex-col">
                <ProductPageLink page={r.url} className="text-sm break-words text-[var(--color-ink-900)]">
                  {r.title}
                </ProductPageLink>
                <span className="text-xs text-[var(--color-ink-500)]">
                  {!r.code.startsWith("#") && <span className="font-mono">{r.code} · </span>}
                  {r.stockText ?? "stoc neprecizat"}
                  {r.sizesMatch === false && <span className="font-medium text-[var(--color-warn)]"> · de verificat: {r.check ?? "dimensiunile"}</span>}
                </span>
              </span>
              <span className="shrink-0 font-mono text-xs text-[var(--color-ink-900)]">{r.priceText ?? "fără preț"}
                {r.priceText && r.priceFrom && <span className="block text-right font-sans text-[11px] text-[var(--color-ink-500)]">{r.priceFrom === "account" ? "prețul contului" : "preț public"}</span>}
              </span>
              <ProductPageButton page={r.url} name={r.title} />
              {r.picked ? (
                <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--color-ok)]">
                  <Check className="size-3.5" aria-hidden />
                  Ales
                </span>
              ) : (
                onPick && (
                  <Button size="sm" variant="secondary" className="h-8 shrink-0 px-2.5 text-xs" disabled={busy !== null} aria-label={`Folosește produsul ${r.title}`} onClick={() => void act(r.code, () => onPick(r.code))}>
                    {busy === r.code && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />}
                    Folosește produsul
                  </Button>
                )
              )}
            </li>
          ))}
        </CardGrid>
      )}
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {s && s.results.length > FIRST && (
          <Button size="sm" variant="ghost" className="h-8 px-2.5 text-xs" onClick={() => setAll(!all)}>
            {all ? "Arată mai puține" : `Arată toate (${s.results.length})`}
          </Button>
        )}
        {onSearch && !searching && words === null && (
          <>
            {!s && (
              <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void act("search", () => onSearch())}>
                <Search className="size-4" aria-hidden />
                Caută pe {catalog}
              </Button>
            )}
            {s && (
              <Button size="sm" variant="ghost" className="h-8 px-2.5 text-xs" disabled={busy !== null} onClick={() => void act("search", () => onSearch(s.query ?? undefined))}>
                Caută din nou
              </Button>
            )}
            {onCareful && s && !s.careful && !s.results.some((r) => r.priceText && r.code !== "#web") && (
              <Button size="sm" variant="ghost" className="h-8 px-2.5 text-xs" disabled={busy !== null} title="Claude citește paginile; costă din bugetul zilnic Claude" onClick={() => void act("search", onCareful)}>
                Caută mai atent
              </Button>
            )}
            <Button size="sm" variant="ghost" className={cn(s && "h-8 px-2.5 text-xs")} onClick={() => setWords(s?.query ?? s?.searched[0] ?? "")}>
              {s ? "Caută cu alte cuvinte" : "Cu alte cuvinte"}
            </Button>
          </>
        )}
      </div>
      {onSearch && !searching && words !== null && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void act("search", () => onSearch(words.trim() || undefined));
          }}
        >
          <label className="flex min-w-0 flex-1 basis-48 flex-col gap-1 text-xs text-[var(--color-ink-700)]">
            Cuvintele căutate pe {catalog} (gol = le aleg eu)
            <input
              autoFocus
              value={words}
              maxLength={200}
              onChange={(e) => setWords(e.target.value)}
              className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-2 text-sm text-[var(--color-ink-900)]"
            />
          </label>
          <Button size="sm" type="submit" disabled={busy !== null}>
            Caută
          </Button>
          <Button size="sm" type="button" variant="ghost" onClick={() => setWords(null)}>
            Renunță
          </Button>
        </form>
      )}
      {error && <p role="alert" className="text-xs text-[var(--color-danger)]">{error}</p>}
    </div>
  );
}

/**
 * A piece of a "Site" request the site gave no usable price for: the price the
 * user saw there, an email instead, or "Nu are piesa". Nothing is sent.
 */
export function SitePriceOptions({ piece, provider, onPrice, onEmail, onMissing }: {
  piece: { item: string; missing?: boolean };
  provider: string;
  onPrice?: (p: SitePrice) => Promise<void>;
  /** Only when the supplier has an address. */
  onEmail?: () => Promise<void>;
  onMissing?: (missing: boolean) => Promise<void>;
}) {
  const [typing, setTyping] = useState(false);
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState<SitePrice["currency"]>("RON");
  const [vat, setVat] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setTyping(false);
      setPrice("");
      setLink("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nu a mers. Încearcă din nou.");
    } finally {
      setBusy(false);
    }
  }

  if (!onPrice && !onEmail && !onMissing) return null;
  const small = "h-8 px-2.5 text-xs";
  const box = "h-9 rounded-[var(--radius-sm)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-2 text-sm text-[var(--color-ink-900)]";
  return (
    <div className="flex flex-col gap-2">
      {piece.missing ? (
        <p className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-ink-700)]">
          {provider} nu are piesa.
          {onMissing && (
            <Button size="sm" variant="ghost" className={small} disabled={busy} onClick={() => void act(() => onMissing(false))}>
              Anulează
            </Button>
          )}
        </p>
      ) : (
        !typing && (
          <div className="flex flex-wrap items-center gap-1">
            {onPrice && (
              <Button size="sm" variant="ghost" className={small} disabled={busy} onClick={() => setTyping(true)} aria-label={`Scrie prețul pentru ${piece.item}`}>
                Scrie prețul
              </Button>
            )}
            {onEmail && (
              <Button size="sm" variant="ghost" className={small} disabled={busy} onClick={() => void act(onEmail)} title="Face o ciornă de email; nu trimite nimic" aria-label={`Cere pe email ${piece.item}`}>
                Cere pe email
              </Button>
            )}
            {onMissing && (
              <Button size="sm" variant="ghost" className={small} disabled={busy} onClick={() => void act(() => onMissing(true))} aria-label={`${provider} nu are ${piece.item}`}>
                Nu are piesa
              </Button>
            )}
          </div>
        )
      )}
      {typing && onPrice && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void act(() => onPrice({ unitPrice: price, currency, vatIncluded: vat, ...(link.trim() ? { productUrl: link.trim() } : {}) }));
          }}
        >
          <label className="flex flex-col gap-1 text-xs text-[var(--color-ink-700)]">
            Preț pe unitate
            <input autoFocus required inputMode="decimal" value={price} maxLength={20} onChange={(e) => setPrice(e.target.value)} className={cn(box, "w-28 font-mono")} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--color-ink-700)]">
            Monedă
            <select value={currency} onChange={(e) => setCurrency(e.target.value as SitePrice["currency"])} className={box}>
              <option value="RON">RON</option>
              <option value="EUR">EUR</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--color-ink-700)]">
            TVA
            <select value={vat ? "cu" : "fara"} onChange={(e) => setVat(e.target.value === "cu")} className={box}>
              <option value="fara">fără TVA</option>
              <option value="cu">cu TVA</option>
            </select>
          </label>
          <label className="flex min-w-0 flex-1 basis-48 flex-col gap-1 text-xs text-[var(--color-ink-700)]">
            Linkul produsului (opțional)
            <input inputMode="url" value={link} maxLength={2000} placeholder="https://…" onChange={(e) => setLink(e.target.value)} className={cn(box, "w-full")} />
          </label>
          <Button size="sm" type="submit" disabled={busy || !price.trim()}>
            Salvează prețul
          </Button>
          <Button size="sm" type="button" variant="ghost" onClick={() => setTyping(false)}>
            Renunță
          </Button>
        </form>
      )}
      {error && <p role="alert" className="text-xs text-[var(--color-danger)]">{error}</p>}
    </div>
  );
}

/**
 * One piece of a request on its supplier's site: the product chosen, the
 * search and what it found, and what else can be done when there is no price.
 * Also under the supplier on the cards to tick (picker.tsx).
 */
export function SitePieceBody({ data, piece: p, live }: { data: SiteProductsData; piece: SitePiece; /** An old card mustn't offer what was already decided. */ live: boolean }) {
  const { searchSite, pickProduct, typeSitePrice, askByEmail, setNotOnSite, ask, asking } = useContext(CardActionsContext);
  const site = data.site ?? data.catalog;
  const search = data.editable && searchSite && !p.missing ? searchSite : undefined;
  return (
    <>
      {p.picked && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-ok)]">
          <span className="min-w-0 break-words">
            Ales: <ProductPageLink page={p.picked.page ?? p.picked.url}>{p.picked.title ?? p.picked.url}</ProductPageLink>
          </span>
          <ProductPageButton page={p.picked.page ?? p.picked.url} name={p.picked.title ?? p.item} />
        </p>
      )}
      {p.price?.state === "to_check" && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-ink-700)]">
          <span>
            Preț de confirmat: <span className="font-mono text-[var(--color-ink-900)]">{p.price.priceText}</span>
          </span>
          {live && ask && (
            <Button size="sm" variant="secondary" className="h-8 px-2.5 text-xs" disabled={asking} onClick={() => ask(`Confirmă prețul de la ${data.provider} pentru „${p.item}”: ${p.price!.priceText}.`, { dealId: data.dealId, needItemIds: [p.needItemId], rfqId: data.rfqId })}>
              Confirmă prețul
            </Button>
          )}
        </p>
      )}
      {site && (
        <SitePieceSearch
          piece={p}
          catalog={site}
          onSearch={search && ((q) => search(data.rfqId, p.needItemId, q))}
          onCareful={search && !data.catalog ? () => search(data.rfqId, p.needItemId, p.search?.query ?? undefined, true) : undefined}
          onPick={data.editable && pickProduct ? (code) => pickProduct(data.rfqId, p.needItemId, code) : undefined}
        />
      )}
      {p.priced && <p className="text-xs text-[var(--color-ok)]">Preț confirmat{p.price?.priceText ? `: ${p.price.priceText}` : ""}</p>}
      {live && data.onSite && !p.priced && (
        <SitePriceOptions
          piece={p}
          provider={data.provider}
          onPrice={typeSitePrice && ((price) => typeSitePrice(data.dealId, data.providerId, p.needItemId, price))}
          onEmail={data.hasEmail && askByEmail ? () => askByEmail(data.rfqId, [p.needItemId]) : undefined}
          onMissing={setNotOnSite && ((missing) => setNotOnSite(data.rfqId, p.needItemId, missing))}
        />
      )}
    </>
  );
}

/** getSiteProducts / searchSupplierSite: the request's pieces in its supplier's catalog, live while a search runs. */
export function SiteProductsCard({ data: snapshot }: { data: SiteProductsData }) {
  const { useSiteProducts = noLive } = useContext(CardActionsContext);
  const live = useSiteProducts(snapshot.rfqId);
  const [all, setAll] = useState(false);
  const asked = new Set(snapshot.pieces.map((p) => p.needItemId));
  // Live, the query has every piece of the request: only the ones asked for, until the user wants the rest.
  const narrowed = snapshot.total !== undefined && snapshot.total > snapshot.pieces.length;
  const data = live ? { ...live, pieces: narrowed && !all ? live.pieces.filter((p) => asked.has(p.needItemId)) : live.pieces } : snapshot;
  return (
    <CardFrame title={`${data.provider}: produse de pe site`} action={<DealAction dealId={data.dealId}>{null}</DealAction>}>
      {!(data.site ?? data.catalog) && <p className="px-3 py-3 text-sm text-[var(--color-ink-700)]">Pe site-ul acestui furnizor nu pot căuta automat.</p>}
      <ul className="divide-y divide-[var(--color-ink-100)]">
        {data.pieces.map((p) => (
          <li key={p.needItemId} className="flex flex-col gap-1.5 bg-[var(--color-ink-50)] px-3 py-2">
            <p className="text-sm font-medium text-[var(--color-ink-900)]">{p.item}</p>
            <SitePieceBody data={data} piece={p} live={!!live} />
          </li>
        ))}
      </ul>
      {narrowed && live && <ShowAll all={all} total={live.pieces.length} of="ale cererii" onClick={() => setAll(!all)} />}
    </CardFrame>
  );
}
