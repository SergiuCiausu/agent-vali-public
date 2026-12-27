import { ArrowUpRight, Globe, Mail, Phone, Star } from "lucide-react";
import { CardGrid, StatusPill, ProductPageButton } from "@agent-vali/ui";
import { AppLink, CardFrame, linkAction } from "./cards";
import type { CompareData, ProviderDetail, ProviderListRow } from "./supply-data";

const empty = (text: string) => <p className="px-3 py-3 text-sm text-[var(--color-ink-700)]">{text}</p>;

function Contacts({ emails, phones, website }: { emails: string[]; phones: string[]; website: string | null }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-ink-700)]">
      {emails[0] && (
        <a href={`mailto:${emails[0]}`} className="inline-flex max-w-full min-w-0 items-center gap-1 hover:underline">
          <Mail className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{emails[0]}</span>
        </a>
      )}
      {phones[0] && (
        <a href={`tel:${phones[0]}`} className="inline-flex items-center gap-1 font-mono hover:underline">
          <Phone className="size-3 shrink-0" aria-hidden />
          {phones[0]}
        </a>
      )}
      {website && (
        <a href={website} target="_blank" rel="noreferrer" className="inline-flex max-w-full min-w-0 items-center gap-1 hover:underline">
          <Globe className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</span>
        </a>
      )}
    </span>
  );
}

/** findProviders */
export function ProvidersCard({ data }: { data: { providers: ProviderListRow[] } }) {
  return (
    <CardFrame title="Furnizori" meta={data.providers.length} action={<AppLink path="/providers" className={linkAction}>Toți</AppLink>}>
      {data.providers.length === 0 ? (
        empty("Niciun furnizor găsit.")
      ) : (
        <CardGrid look="cells">
          {data.providers.map((p) => (
            <li key={p.id} className="flex flex-col gap-1 px-3 py-2">
              <span className="flex items-baseline justify-between gap-2">
                <AppLink path={`/providers/${p.id}`} className="line-clamp-2 min-w-0 text-sm font-medium break-words text-[var(--color-ink-900)] hover:underline">
                  {p.name}
                </AppLink>
                <span className="shrink-0 text-xs text-[var(--color-ink-500)]">{p.channel}</span>
              </span>
              {(p.categories.length > 0 || p.brands.length > 0) && (
                <span className="truncate text-xs text-[var(--color-ink-500)]">{[...p.categories, ...p.brands].join(" · ")}</span>
              )}
              <Contacts emails={p.emails} phones={p.phones} website={p.website} />
            </li>
          ))}
        </CardGrid>
      )}
    </CardFrame>
  );
}

/** getProvider */
export function ProviderCard({ p }: { p: ProviderDetail }) {
  return (
    <CardFrame
      title={p.name}
      action={
        <AppLink path={`/providers/${p.id}`} className={linkAction}>
          Deschide <ArrowUpRight className="size-3" aria-hidden />
        </AppLink>
      }
    >
      <div className="flex flex-col gap-2 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusPill tone="neutral">{`Preferă: ${p.channelLabel}`}</StatusPill>
          {!p.active && <StatusPill tone="warn">Dezactivat</StatusPill>}
          {p.rating !== null && (
            <span className="inline-flex items-center gap-0.5 font-mono text-xs text-[var(--color-ink-700)]">
              <Star className="size-3" aria-hidden />
              {p.rating}/5
            </span>
          )}
        </div>
        {(p.categories.length > 0 || p.brands.length > 0) && <p className="text-xs text-[var(--color-ink-700)]">{[...p.categories, ...p.brands].join(" · ")}</p>}
        <Contacts emails={p.emails} phones={p.phones} website={p.website} />
        {p.contactPerson && <p className="text-xs text-[var(--color-ink-500)]">Contact: {p.contactPerson}</p>}
        <p className="font-mono text-xs text-[var(--color-ink-500)]">
          {p.stats.rfqs} cereri · {p.stats.replies} răspunsuri{p.stats.avgReplyHours !== null ? ` · răspunde în ~${Math.round(p.stats.avgReplyHours)} h` : ""} · {p.stats.wins} câștigate
        </p>
      </div>
      {p.recent.length > 0 && (
        <ul className="divide-y divide-[var(--color-ink-100)] border-t border-[var(--color-ink-100)]">
          {p.recent.slice(0, 5).map((r) => (
            <li key={r.id}>
              <AppLink path={`/deals/${r.dealId}`} className="flex items-baseline justify-between gap-2 px-3 py-1.5 hover:bg-[var(--color-ink-50)]">
                <span className="min-w-0 truncate text-xs text-[var(--color-ink-900)]">{r.client ?? r.dealName}</span>
                <span className="shrink-0 font-mono text-xs text-[var(--color-ink-500)]">{r.sentText ?? "ciornă"}</span>
              </AppLink>
            </li>
          ))}
        </ul>
      )}
    </CardFrame>
  );
}

/** The compared prices that have a product page, under the options. */
function ComparedPages({ pieces }: { pieces: CompareData["pieces"] }) {
  const rows = (Array.isArray(pieces) ? pieces : []).flatMap((p) => (p.rows ?? []).filter((r) => r.page && !r.superseded).map((r) => ({ ...r, piece: p.piece })));
  if (!rows.length) return null;
  return (
    <details open={rows.length <= 4} className="border-t border-[var(--color-ink-100)] px-3 py-2">
      <summary className="min-h-8 cursor-pointer text-xs font-medium text-[var(--color-ink-700)]">Produsele pe site-urile furnizorilor ({rows.length})</summary>
      <ul className="mt-1 flex flex-col gap-1.5">
        {rows.map((r, i) => (
          <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-[var(--color-ink-700)]">
            <span className="min-w-0 flex-1 basis-40 break-words">
              {r.piece} <span className="text-[var(--color-ink-500)]">· {r.supplier}</span>
              {r.total && <span className="font-mono text-[var(--color-ink-900)]"> · {r.total}</span>}
            </span>
            <ProductPageButton page={r.page} name={`${r.piece}, ${r.supplier}`} />
          </li>
        ))}
      </ul>
    </details>
  );
}

/** compareQuotes: the options, best first; the per-piece table stays on the deal page. */
export function CompareCard({ data }: { data: CompareData }) {
  return (
    <CardFrame title="Variante de ofertă" meta={data.options.length}>
      {data.missing.length > 0 && (
        <p className="border-b border-[var(--color-ink-100)] bg-[var(--color-warn-tint)] px-3 py-2 text-xs text-[var(--color-ink-900)]">
          Fără preț confirmat: {data.missing.join(", ")}
        </p>
      )}
      {data.options.length === 0 ? (
        empty("Nicio variantă încă: lipsesc prețuri confirmate.")
      ) : (
        <ol className="divide-y divide-[var(--color-ink-100)]">
          {data.options.slice(0, 3).map((o) => (
            <li key={o.key} className="flex flex-col gap-1 px-3 py-2">
              <span className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 text-sm font-medium text-[var(--color-ink-900)]">
                  {o.title}
                  {o.also.length > 0 && <span className="font-normal text-[var(--color-ink-500)]"> · și {o.also.join(", ").toLowerCase()}</span>}
                </span>
                <span className="shrink-0 font-mono text-sm text-[var(--color-ink-900)]">{o.totalText}</span>
              </span>
              <span className="flex flex-wrap items-center gap-1.5">
                {o.best && <StatusPill tone="ok">Recomandată</StatusPill>}
                <span className="font-mono text-xs text-[var(--color-ink-700)]">{o.lead}</span>
                {o.delivery && <span className="font-mono text-xs text-[var(--color-ink-500)]">transport {o.delivery}</span>}
              </span>
              <span className="text-xs text-[var(--color-ink-700)]">{o.suppliers.join(", ")}</span>
              {o.reasons.length > 0 && <span className="text-xs text-[var(--color-ink-500)]">{o.reasons.join(" · ")}</span>}
            </li>
          ))}
        </ol>
      )}
      <ComparedPages pieces={data.pieces} />
      {data.offer && (
        <p className="border-t border-[var(--color-ink-100)] px-3 py-2 text-xs text-[var(--color-ink-700)]">
          Oferta {data.offer.number}: <span className="font-mono">{data.offer.net}</span> fără TVA · {data.offer.status}
        </p>
      )}
      {data.ratesDay && <p className="px-3 pb-2 text-xs text-[var(--color-ink-500)]">Curs BNR din {data.ratesDay}</p>}
    </CardFrame>
  );
}
