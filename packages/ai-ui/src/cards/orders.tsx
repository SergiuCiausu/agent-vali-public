import { Truck } from "lucide-react";
import { CardGrid, cn, StatusPill, type StatusTone } from "@agent-vali/ui";
import { AppLink, CardFrame, linkAction, DealOpen, splitFocus } from "./cards";
import type { DealOrders, DeliveryRow, HistoryData, KpiTile, NotificationView } from "./orders-data";

const empty = (text: string) => <p className="px-3 py-3 text-sm text-[var(--color-ink-700)]">{text}</p>;

const ORDER_TONE: Record<string, StatusTone> = { draft: "neutral", placed: "warn", confirmed: "ok", shipped: "ok", delivered: "ok", cancelled: "neutral" };

/** getDealOrders */
export function DealOrdersCard({ data }: { data: DealOrders }) {
  const { first, rest } = splitFocus(data.orders, data.focus, (o, id) => o.id === id);
  return (
    <CardFrame
      title="Comenzi la furnizori"
      meta={data.orders.length}
      action={
        <DealOpen id={data.dealId} label="oportunitatea" />
      }
    >
      {data.orders.length === 0 ? (
        empty(data.canPrepare ? "Nicio comandă încă; se pot pregăti din oferta acceptată." : "Nicio comandă.")
      ) : (
        <CardGrid look="cells">
          {[...first, ...rest].map((o) => (
            <li key={o.id} className={cn("flex flex-col gap-1 px-3 py-2", first.includes(o) && rest.length > 0 && "bg-[var(--color-brand-50)]")}>
              <span className="flex items-baseline justify-between gap-2">
                <span title={o.supplier} className="line-clamp-2 min-w-0 text-sm font-medium break-words text-[var(--color-ink-900)]">{o.supplier}</span>
                {o.totalText && <span className="shrink-0 font-mono text-xs text-[var(--color-ink-700)]">{o.totalText}</span>}
              </span>
              <span className="flex flex-wrap items-center gap-1.5">
                <StatusPill tone={o.late ? "danger" : (ORDER_TONE[o.status] ?? "neutral")}>{o.late ? `${o.statusText}, întârziată` : o.statusText}</StatusPill>
                {o.proposal && <StatusPill tone="warn">{o.proposal.label}</StatusPill>}
                {o.difference && <StatusPill tone="warn">Diferență de rezolvat</StatusPill>}
                <span className="text-xs text-[var(--color-ink-500)]">{o.channelText}</span>
              </span>
              {(o.promisedText || o.trackingNo) && (
                <span className="flex flex-wrap items-center gap-x-3 text-xs text-[var(--color-ink-700)]">
                  {o.promisedText && <span className="font-mono">livrare {o.promisedText}</span>}
                  {o.trackingNo && (
                    <span className="inline-flex min-w-0 items-center gap-1 font-mono [overflow-wrap:anywhere]">
                      <Truck className="size-3 shrink-0" aria-hidden />
                      {[o.carrier, o.trackingNo].filter(Boolean).join(" ")}
                    </span>
                  )}
                </span>
              )}
              <span className="text-xs break-words text-[var(--color-ink-500)]">
                {o.lines.map((l) => `${l.qtyText} × ${l.description}${l.deliveredText ? ` (${l.deliveredText})` : ""}`).join(" · ")}
              </span>
            </li>
          ))}
        </CardGrid>
      )}
    </CardFrame>
  );
}

/** listDeliveries */
export function DeliveriesCard({ data }: { data: { rows: DeliveryRow[] } }) {
  return (
    <CardFrame title="Livrări" meta={data.rows.length} action={<AppLink path="/livrari" className={linkAction}>Toate</AppLink>}>
      {data.rows.length === 0 ? (
        empty("Nimic de livrat.")
      ) : (
        <CardGrid look="cells">
          {data.rows.map((r) => (
            <li key={r.dealId}>
              <AppLink path={`/deals/${r.dealId}`} className="flex h-full flex-col gap-1 px-3 py-2 hover:bg-[var(--color-ink-50)]">
                <span className="flex items-baseline justify-between gap-2">
                  <span title={r.client ?? r.name} className="line-clamp-2 min-w-0 text-sm font-medium break-words text-[var(--color-ink-900)]">{r.client ?? r.name}</span>
                  {r.lastText && <span className="shrink-0 font-mono text-xs text-[var(--color-ink-700)]">{r.lastText}</span>}
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-xs text-[var(--color-ink-700)]">
                    {r.delivered}/{r.orders} livrate
                  </span>
                  {r.late > 0 && <StatusPill tone="danger">{`${r.late} întârziate`}</StatusPill>}
                  {r.marginText && <span className={cn("font-mono text-xs", r.marginNegative ? "text-[var(--color-danger)]" : "text-[var(--color-ink-500)]")}>marjă {r.marginText}</span>}
                </span>
              </AppLink>
            </li>
          ))}
        </CardGrid>
      )}
    </CardFrame>
  );
}

/** getKpis */
export function KpisCard({ data }: { data: { tiles: KpiTile[] } }) {
  return (
    <CardFrame title="Cifrele zilei">
      <dl className="grid grid-cols-2 gap-px bg-[var(--color-ink-100)]">
        {data.tiles.map((t) => (
          <div key={t.key} className="flex flex-col gap-0.5 bg-[var(--color-surface)] px-3 py-2">
            <dt className="text-xs text-[var(--color-ink-500)]">{t.label}</dt>
            <dd className={cn("font-mono text-base font-semibold", t.alert ? "text-[var(--color-danger)]" : "text-[var(--color-ink-900)]")}>{t.value}</dd>
            {t.note && <dd className="text-xs text-[var(--color-ink-500)]">{t.note}</dd>}
          </div>
        ))}
      </dl>
    </CardFrame>
  );
}

/** getNotifications */
export function NotificationsCard({ data }: { data: { unread: number; notifications: NotificationView[] } }) {
  return (
    <CardFrame title="Notificări" meta={data.unread ? `${data.unread} necitite` : undefined}>
      {data.notifications.length === 0 ? (
        empty("Nicio notificare.")
      ) : (
        <CardGrid look="cells">
          {data.notifications.slice(0, 10).map((n) => {
            const body = (
              <>
                <span className={cn("text-sm break-words text-[var(--color-ink-900)]", !n.read && "font-medium")}>{n.title}</span>
                {n.body && <span className="line-clamp-2 text-xs text-[var(--color-ink-700)]">{n.body}</span>}
                <span className="font-mono text-xs text-[var(--color-ink-500)]">{n.atText}</span>
              </>
            );
            return (
              <li key={n.id}>
                {n.dealId ? (
                  <AppLink path={`/deals/${n.dealId}`} className="flex h-full flex-col gap-0.5 px-3 py-2 hover:bg-[var(--color-ink-50)]">
                    {body}
                  </AppLink>
                ) : (
                  <div className="flex flex-col gap-0.5 px-3 py-2">{body}</div>
                )}
              </li>
            );
          })}
        </CardGrid>
      )}
    </CardFrame>
  );
}

/** getDealHistory */
export function HistoryCard({ data }: { data: HistoryData }) {
  return (
    <CardFrame
      title="Istoric"
      meta={data.events.length}
      action={
        <DealOpen id={data.dealId} label="oportunitatea" />
      }
    >
      {data.events.length === 0 ? (
        empty("Nimic înregistrat încă.")
      ) : (
        <ol className="divide-y divide-[var(--color-ink-100)]">
          {data.events.slice(0, 15).map((e, i) => (
            <li key={i} className="flex flex-col gap-0.5 px-3 py-1.5">
              <span className="text-xs text-[var(--color-ink-900)]">{e.text}</span>
              <span className="font-mono text-xs text-[var(--color-ink-500)]">
                {e.atText}
                {e.who ? ` · ${e.who}` : ""}
              </span>
            </li>
          ))}
        </ol>
      )}
    </CardFrame>
  );
}
