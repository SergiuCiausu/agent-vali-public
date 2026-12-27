import type { ReactNode } from "react";
import { CardGrid, cn, ProductPageButton } from "@agent-vali/ui";
import type { ProductPage } from "@agent-vali/core";
import { CardFrame } from "./cards";
import { PROSPECT_TITLES } from "../prospect/meta";

/**
 * Any result without a card of its own: its lists as rows and its facts as
 * label/value, in Romanian. The web app shows its own live panels for most of
 * these (CardActions.render); the extension, and old saved answers, show this.
 */

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === "string" ? v.trim() || null : typeof v === "number" ? String(v).replace(".", ",") : typeof v === "boolean" ? (v ? "da" : "nu") : null);

const TITLES: Record<string, string> = {
  ...PROSPECT_TITLES,
  getQuotes: "Prețuri primite",
  getSupplierReplies: "Emailuri de la furnizori",
  getOffer: "Oferta către client",
  offerPdf: "PDF-ul ofertei",
  findOfferProduct: "Produse",
  getFollowUps: "Follow-up cu clientul",
  getDeliveryStatus: "Livrarea",
  listOrders: "Comenzi la furnizori",
  listFutureTasks: "Viitoare",
  getSiteSearch: "Găsite pe site-uri",
  getProviderCatalog: "Catalogul furnizorului",
  getClaudeSpend: "Cheltuiala Claude",
  getStageOptions: "Etape posibile",
  getWorkflowGuide: "Cum se lucrează",
  listClients: "Clienți și contacte",
  getClient: "Client",
  getBatches: "Cereri către mai mulți furnizori",
  getEmailTemplates: "Șabloane de email",
  getSettings: "Setări",
  getBrokenCategories: "Categorii de reparat",
  listChats: "Conversații",
  openView: "Deschide",
  openForm: "Formular",
  draftEmail: "Emailul ofertei",
  getLeadHandoffs: "Leaduri primite din lead-discovery",
  getLeadHandoff: "Lead primit din lead-discovery",
};

/** The keys worth a line, in this order; anything else is for the model, not the user. */
const FACTS: Record<string, string> = {
  name: "Nume",
  topic: "Despre",
  number: "Număr",
  stage: "Etapa",
  current: "Etapa acum",
  stageInApp: "În aplicație",
  status: "Stare",
  query: "Căutat",
  to: "Către",
  subject: "Subiect",
  body: "Text",
  toName: "Persoana",
  clientEmail: "Email client",
  validUntil: "Valabilă până",
  paymentTerms: "Plata",
  leadTime: "Termen",
  costText: "Cost",
  lastDayText: "Ultima livrare",
  marginText: "Marja",
  total: "Total",
  lastSyncText: "Ultima sincronizare",
  error: "Eroare",
  message: "Mesaj",
  next: "Mai departe",
};

const ROW_TITLE = ["name", "description", "title", "subject", "supplier", "provider", "providerName", "firstItem", "label", "text", "content", "broken", "fileName"];
const ROW_SUB = [
  "value", "client", "provider", "supplier", "priceText", "price", "listedText", "sell", "qtyText", "qty", "stage", "statusText", "status", "orderNo", "totalText", "total", "sub", "guess",
  "received", "at", "atText", "sent", "sentText", "createdText", "updatedText", "tryAgainOn", "promisedText", "stockText", "error",
];
const MAX_ROWS = 12;

export function rowOf(r: unknown): { title: string; sub: string | null } | null {
  if (!isObj(r)) {
    const t = text(r);
    return t ? { title: t, sub: null } : null;
  }
  const key = ROW_TITLE.find((k) => text(r[k]));
  if (!key) return null;
  const sub = [...new Set(ROW_SUB.filter((k) => k !== key).flatMap((k) => text(r[k]) ?? []))].slice(0, 3).join(" · ");
  return { title: text(r[key])!, sub: sub || null };
}

/** The lists of a result, one level into plain objects (offer.lines, run.suppliers). */
function listsOf(data: unknown, depth = 0): unknown[][] {
  if (Array.isArray(data)) return [data];
  if (!isObj(data) || depth > 1) return [];
  return Object.values(data).flatMap((v) => (Array.isArray(v) ? [v] : isObj(v) ? listsOf(v, depth + 1) : []));
}

/** A price's or an offer line's product page; a catalog's rows have only the address. */
const pageOf = (tool: string, r: unknown): ProductPage | string | null => {
  if (!isObj(r)) return null;
  if (isObj(r.page) && typeof r.page.url === "string") return r.page as ProductPage;
  return tool === "getProviderCatalog" ? text(r.url) : null;
};

export function ResultCard({ name, data, title, action, onRow }: { name: string; data: unknown; title?: string; action?: ReactNode; onRow?: (row: Obj) => void }) {
  const top = isObj(data) ? data : {};
  const inner = isObj(top.offer) ? top.offer : isObj(top.run) ? top.run : {};
  const facts = Object.entries(FACTS).flatMap(([k, label]) => {
    const v = text(top[k]) ?? text(inner[k]);
    return v ? [{ label, v }] : [];
  });
  const lists = listsOf(data)
    .map((l) => l.flatMap((raw) => { const row = rowOf(raw); return row ? [{ ...row, raw }] : []; }))
    .filter((l) => l.length);
  const url = text(top.url);
  return (
    <CardFrame title={title ?? TITLES[name] ?? "Rezultat"} action={action}>
      {facts.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 px-3 py-2 text-xs">
          {facts.slice(0, 10).map((f) => (
            <div key={f.label} className="contents">
              <dt className="text-[var(--color-ink-500)]">{f.label}</dt>
              <dd className="min-w-0 break-words whitespace-pre-wrap text-[var(--color-ink-900)]">{f.v}</dd>
            </div>
          ))}
        </dl>
      )}
      {url && /^https?:\/\//.test(url) && (
        <p className="px-3 py-2">
          <a href={url} target="_blank" rel="noreferrer" className="text-sm font-medium text-[var(--color-brand-700)] hover:underline">
            Deschide fișierul
          </a>
        </p>
      )}
      {lists.slice(0, 4).map((rows, n) => (
        <div key={n} className="border-t border-[var(--color-ink-100)] first:border-t-0">
          <CardGrid look="cells">
            {rows.slice(0, MAX_ROWS).map((r, i) => {
              const body = (
                <>
                  <span className="line-clamp-2 text-sm break-words text-[var(--color-ink-900)]">{r.title}</span>
                  {r.sub && <span className="line-clamp-2 text-xs break-words text-[var(--color-ink-500)]">{r.sub}</span>}
                </>
              );
              const raw = r.raw;
              return (
                <li key={i}>
                  {onRow && isObj(raw) && typeof raw.id === "string" ? (
                    <button type="button" onClick={() => onRow(raw)} className={cn("flex h-full min-h-11 w-full flex-col justify-center px-3 py-2 text-left hover:bg-[var(--color-ink-50)]")}>
                      {body}
                    </button>
                  ) : (
                    <div className="flex flex-col px-3 py-2">{body}</div>
                  )}
                  <ProductPageButton page={pageOf(name, raw)} name={r.title} className="mx-3 mb-2" />
                </li>
              );
            })}
          </CardGrid>
          {rows.length > MAX_ROWS && <p className="px-3 py-1.5 text-xs text-[var(--color-ink-500)]">și încă {rows.length - MAX_ROWS}</p>}
        </div>
      ))}
      {facts.length === 0 && lists.length === 0 && !url && <p className="px-3 py-2 text-sm text-[var(--color-ink-500)]">Nimic de arătat.</p>}
    </CardFrame>
  );
}
