import { useContext, useState } from "react";
import { Eye } from "lucide-react";
import { Button, buttonVariants, CardGrid, cn, StatusPill, type StatusTone } from "@agent-vali/ui";
import { CardActionsContext } from "./actions";
import { CardFrame, LinkContext } from "./cards";
import type { RequestRow, RequestsData } from "./requests-data";

const GROUPS: Array<{ key: RequestRow["group"]; title: string; tone: StatusTone }> = [
  { key: "send", title: "De trimis", tone: "neutral" },
  { key: "you", title: "Au nevoie de tine", tone: "warn" },
  { key: "late", title: "Întârzie", tone: "danger" },
  { key: "waiting", title: "Așteaptă răspuns", tone: "neutral" },
  { key: "manual", title: "Trimise manual", tone: "neutral" },
  { key: "done", title: "Cu răspuns", tone: "ok" },
];

/** Requests by what they need next, each with its text. The same in the "Cereri de ofertă" window and in the chat. */
export function RequestGroups({ rows, counts }: { rows: RequestRow[]; counts?: RequestsData["counts"] }) {
  return (
    <div className="flex flex-col gap-4">
      {GROUPS.map((g) => {
        const list = rows.filter((r) => r.group === g.key);
        if (!list.length) return null;
        return (
          <section key={g.key}>
            <h3 className="mb-1.5 text-sm font-semibold text-[var(--color-ink-900)]">
              {g.title} <span className="font-mono text-xs font-normal text-[var(--color-ink-500)]">{counts?.[g.key] ?? list.length}</span>
            </h3>
            <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-ink-100)]">
              <CardGrid look="cells">
                {list.map((r) => <RequestItem key={r.id} r={r} tone={g.tone} />)}
              </CardGrid>
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Longer texts (the user's own, or an equipment's) start folded. */
const LONG = 400;

function RequestItem({ r, tone }: { r: RequestRow; tone: StatusTone }) {
  const { preview } = useContext(CardActionsContext);
  const { appUrl, newTab } = useContext(LinkContext);
  const [full, setFull] = useState(false);
  const deal = r.client ? `${r.deal} · ${r.client}` : r.deal;
  const facts = [
    r.channelText,
    r.pieces.length ? `${r.pieces.length} ${r.pieces.length === 1 ? "poziție" : "poziții"}` : null,
    r.sentText ? `trimisă ${r.sentText}` : null,
    r.deadlineText && !r.editable ? `termen ${r.deadlineText}` : null,
  ].filter(Boolean).join(" · ");
  const long = (r.text?.length ?? 0) > LONG;
  const canSend = r.editable && !!preview;
  return (
    <li className="flex flex-col gap-1.5 px-3 py-2.5">
      <span title={r.supplier ?? deal} className="line-clamp-2 text-sm font-medium text-[var(--color-ink-900)]">{r.supplier ?? deal}</span>
      {r.supplier && <span title={deal} className="line-clamp-2 text-xs text-[var(--color-ink-500)]">{deal}</span>}
      <span className="flex flex-wrap items-center gap-1.5">
        <StatusPill tone={tone}>{r.stateText}</StatusPill>
        <span className="text-xs text-[var(--color-ink-500)]">{r.source === "manual" ? "trimisă manual" : "din aplicație"}</span>
      </span>
      {facts && <span className="text-xs text-[var(--color-ink-500)]">{facts}</span>}
      {(r.text || r.subject) && (
        <div className="rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] px-2.5 py-2 text-xs text-[var(--color-ink-700)]">
          {r.to && <p className="text-[var(--color-ink-500)]">Către: {r.to}</p>}
          {r.subject && <p className="font-medium text-[var(--color-ink-900)]">{r.subject}</p>}
          {r.text ? (
            <p className="mt-1 whitespace-pre-wrap">{long && !full ? `${r.text.slice(0, LONG)}…` : r.text}</p>
          ) : (
            r.source === "manual" && <p className="mt-1 text-[var(--color-ink-500)]">Textul nu s-a putut citi.</p>
          )}
          {long && (
            <button type="button" onClick={() => setFull(!full)} aria-expanded={full} className="mt-1 font-medium text-[var(--color-brand-700)] hover:underline">
              {full ? "Mai puțin" : "Tot textul"}
            </button>
          )}
        </div>
      )}
      <span className="mt-auto flex flex-wrap gap-2 pt-1">
        {canSend && (
          <Button size="sm" variant="secondary" className="h-8 px-2.5 text-xs" onClick={() => preview(r.dealId)}>
            <Eye className="size-3.5" aria-hidden />
            Verifică și trimite
          </Button>
        )}
        {/* A real link, not AppLink: on the chat page that one picks the opportunity instead of opening it. */}
        <a
          href={`${appUrl}/deals/${r.dealId}`}
          target={newTab ? "_blank" : undefined}
          rel={newTab ? "noreferrer" : undefined}
          className={cn(buttonVariants({ size: "sm", variant: "ghost" }), "h-8 px-2.5 text-xs", !canSend && "-ml-2.5")}
        >
          Deschide
        </a>
      </span>
    </li>
  );
}

/** getRequestsInProgress */
export function RequestsCard({ data }: { data: RequestsData }) {
  const hidden = data.total - data.rows.length;
  return (
    <CardFrame title={data.scope === "chat" ? "Cererile din conversație" : "Cereri în lucru"} meta={data.total}>
      <div className="px-3 py-3">
        {data.rows.length ? <RequestGroups rows={data.rows} counts={data.counts} /> : <p className="text-sm text-[var(--color-ink-700)]">Nicio cerere aici.</p>}
        {hidden > 0 && <p className="mt-3 text-xs text-[var(--color-ink-500)]">Încă {hidden} în fereastra „Cereri de ofertă” din aplicație.</p>}
      </div>
    </CardFrame>
  );
}
