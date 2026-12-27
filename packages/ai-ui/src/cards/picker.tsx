import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Eye, Loader2, Plus } from "lucide-react";
import { Button, ProviderContact, StatusPill, cn, type StatusTone } from "@agent-vali/ui";
import { canStillChange } from "./board-data";
import { siteStatus } from "./need-data";
import { SitePieceBody } from "./site-products";
import { CardActionsContext, type DraftView, type SupplierPick } from "./actions";

/**
 * Ticking suppliers and the drafts that come out of it (docs/opportunity-tabs-plan.md),
 * shared by the suppliers from the list and the ones found on the web.
 */

const STATUS: Record<string, { label: string; tone: StatusTone }> = {
  draft: { label: "Ciornă", tone: "neutral" },
  failed: { label: "Netrimisă", tone: "danger" },
  sending: { label: "Se trimite", tone: "warn" },
  sent: { label: "Trimisă", tone: "ok" },
  unknown: { label: "Neclar", tone: "warn" },
  answered: { label: "A răspuns", tone: "ok" },
  replied: { label: "A răspuns", tone: "ok" },
  declined: { label: "Refuz", tone: "neutral" },
  no_reply: { label: "Fără răspuns", tone: "neutral" },
};
export const statusOf = (s: string) => STATUS[s] ?? { label: s, tone: "neutral" as StatusTone };

/** One supplier under one piece. `who`: the same supplier under two pieces, or found twice, is one request. */
export type PickOption = { key: string; who: string; /** Asked on its website: prices are searched there, no draft to send. */ site: boolean; pick: SupplierPick };

const errorText = (err: unknown) => (err instanceof Error ? err.message.replace(/^.*ConvexError:\s*/, "").slice(0, 200) : "Nu a mers.");
const noLive = () => undefined;
const sitesText = (n: number) => `${n} ${n === 1 ? "site" : "site-uri"}`;
const requestsText = (n: number) => `${n} ${n === 1 ? "cerere" : "cereri"}`;

/** `options`: what can be ticked now. One that got its draft meanwhile isn't among them, so its tick falls off. */
export function usePicker(dealId: string, options: PickOption[]) {
  const { prepare } = useContext(CardActionsContext);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const chosen = options.filter((o) => picked.has(o.key));

  const set = (list: PickOption[], on: boolean) => {
    setError(null);
    setPicked((prev) => {
      const next = new Set(prev);
      for (const o of list) if (on) next.add(o.key);
      else next.delete(o.key);
      return next;
    });
  };

  async function run() {
    if (!prepare || busy || !chosen.length) return;
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const r = await prepare(dealId, chosen.map((o) => o.pick));
      setPicked(new Set());
      setNote(r.sent.length ? `Cererea a plecat deja, nu am schimbat-o: ${r.sent.join(", ")}.` : null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const count = (site: boolean) => new Set(chosen.filter((o) => o.site === site).map((o) => o.who)).size;
  return { options, chosen, requests: count(false), sites: count(true), isOn: (o: PickOption) => picked.has(o.key), set, run, busy, error, note };
}
export type Picker = ReturnType<typeof usePicker>;

const box = "size-4 shrink-0 accent-[var(--color-brand-600)]";

/** "Toți (8)": ticks these, or unticks them when all are. Half when only some are. */
export function PickAll({ picker, options, label }: { picker: Picker; options: PickOption[]; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const on = options.filter(picker.isOn).length;
  const all = on > 0 && on === options.length;
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = on > 0 && !all;
  }, [on, all]);
  if (!options.length) return null;
  return (
    <label className="inline-flex min-h-8 cursor-pointer items-center gap-2 text-xs font-medium text-[var(--color-ink-700)]">
      <input ref={ref} type="checkbox" className={box} checked={all} disabled={picker.busy} onChange={() => picker.set(options, !all)} />
      {label} ({options.length})
    </label>
  );
}

/** A supplier to tick: the whole tile is the click area, its links still open. */
export function PickTile({ picker, option, name, children, tag }: { picker: Picker; option: PickOption; name: string; children: ReactNode; tag?: string | null }) {
  const on = picker.isOn(option);
  return (
    <label className={cn("flex h-full cursor-pointer items-start gap-2 rounded-[var(--radius-sm)] px-2 py-2", on ? "bg-[var(--color-brand-50)] ring-1 ring-[var(--color-brand-500)]/40 ring-inset" : "bg-[var(--color-ink-50)] hover:bg-[var(--color-ink-100)]")}>
      <input type="checkbox" aria-label={name} className={cn(box, "mt-0.5")} checked={on} disabled={picker.busy} onChange={() => picker.set([option], !on)} />
      <span className="min-w-0 flex-1">{children}</span>
      {tag && <span className="shrink-0 text-[11px] text-[var(--color-ink-500)]">{tag}</span>}
    </label>
  );
}

type Shown = { pieceId: string; name: string };
/**
 * Where each request's text is drawn: under the first of its pieces on the
 * card. The others point to it, so one email never looks like two.
 */
export function homes(pieces: Array<Shown & { drafts: DraftView[] }>): Map<string, Shown> {
  const out = new Map<string, Shown>();
  for (const p of pieces)
    for (const d of p.drafts) if (!out.has(d.id) && d.itemIds.includes(p.pieceId)) out.set(d.id, { pieceId: p.pieceId, name: p.name });
  return out;
}

const LONG = 400;

/** A supplier already asked about this piece: its request's state and, until it leaves, the text. */
export function DraftTile({ draft, pieceId, home, scope, contact, children, state, footer }: { draft: DraftView; pieceId: string; home: Shown | undefined; /** Unique per card: the jump stays in it. */ scope: string; contact: Parameters<typeof ProviderContact>[0]; children?: ReactNode; /** Where the request stands, when the card knows more than its status. */ state?: { label: string; tone: StatusTone }; footer?: ReactNode }) {
  const { editNeed } = useContext(CardActionsContext);
  const [full, setFull] = useState(false);
  const s = statusOf(draft.status);
  const domId = (piece: string) => `${scope}-${draft.id}-${piece}`;
  const open = canStillChange(draft.status);
  const text = draft.text ?? "";
  return (
    <div id={domId(pieceId)} className="flex h-full flex-col gap-1.5 rounded-[var(--radius-sm)] border border-[var(--color-ink-100)] bg-[var(--color-surface)] px-2 py-2">
      <ProviderContact {...contact} />
      {children}
      <span className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--color-ink-500)]">
        <StatusPill tone={state?.tone ?? s.tone}>{siteStatus(draft) ?? state?.label ?? s.label}</StatusPill>
        <span className="min-w-0 truncate" title={draft.to ?? undefined}>{draft.channelText}{draft.to && draft.to !== contact.email ? ` către ${draft.to}` : ""}</span>
      </span>
      {!draft.itemIds.includes(pieceId) ? (
        <span className="text-xs text-[var(--color-ink-500)]">Cererea a plecat fără piesa asta.</span>
      ) : draft.channel === "web" ? (
        <SitePrices draft={draft} pieceId={pieceId} />
      ) : home && home.pieceId !== pieceId ? (
        <button
          type="button"
          onClick={() => document.getElementById(domId(home.pieceId))?.scrollIntoView({ block: "center", behavior: "smooth" })}
          className="line-clamp-2 text-left text-xs text-[var(--color-brand-700)] hover:underline"
        >
          În aceeași cerere cu „{home.name}”
        </button>
      ) : (
        open &&
        text && (
          <div className="rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] px-2 py-1.5 text-xs text-[var(--color-ink-700)]">
            {draft.translating && (
              <p role="status" className="mb-1 flex items-center gap-1.5 text-[var(--color-ink-500)]">
                <Loader2 className="size-3 animate-spin motion-reduce:animate-none" aria-hidden />
                Se traduce…
              </p>
            )}
            {draft.subject && <p className="font-medium text-[var(--color-ink-900)]">{draft.subject}</p>}
            <p className="mt-0.5 whitespace-pre-wrap">{text.length > LONG && !full ? `${text.slice(0, LONG)}…` : text}</p>
            {text.length > LONG && (
              <button type="button" onClick={() => setFull(!full)} aria-expanded={full} className="mt-1 font-medium text-[var(--color-brand-700)] hover:underline">
                {full ? "Mai puțin" : "Tot textul"}
              </button>
            )}
          </div>
        )
      )}
      {open && draft.problem && <span className="text-xs text-[var(--color-danger)]">{draft.problem}</span>}
      {footer}
      {open && editNeed && home?.pieceId === pieceId && (
        <button type="button" onClick={() => editNeed(draft.dealId)} className="mt-auto self-start text-xs font-medium text-[var(--color-brand-700)] hover:underline">
          Modifică
        </button>
      )}
    </div>
  );
}

/** A supplier asked on its website: the piece's prices there, live while they are searched. */
function SitePrices({ draft, pieceId }: { draft: DraftView; pieceId: string }) {
  const { useSiteProducts = noLive } = useContext(CardActionsContext);
  const data = useSiteProducts(draft.id);
  const piece = data?.pieces.find((p) => p.needItemId === pieceId);
  if (!data || !piece) return <span className="text-xs text-[var(--color-ink-500)]">Prețul se caută pe site-ul furnizorului.</span>;
  return <SitePieceBody data={data} piece={piece} live />;
}

/** Stays at the bottom of the card while it's on screen: what is ticked, and the drafts ready to check. */
export function PickBar({ picker, dealId, drafts, all = picker.options, children }: { picker: Picker; dealId: string; /** What "Toți" ticks, when not everything. */ all?: PickOption[]; /** The card's requests that can still be sent. */ drafts: DraftView[]; children?: ReactNode }) {
  const { prepare, preview } = useContext(CardActionsContext);
  const { requests, sites } = picker;
  const translating = drafts.filter((d) => d.translating).length;
  if (!prepare || (!picker.options.length && !drafts.length && !picker.note)) return null;
  return (
    <div className="sticky bottom-0 z-[4] flex flex-col gap-2 border-t border-[var(--color-ink-100)] bg-[var(--color-surface)] px-3 py-2">
      {drafts.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span role="status" className="min-w-0 flex-1 text-xs font-medium text-[var(--color-ok)]">
            {drafts.length === 1 ? "O ciornă gata" : `${drafts.length} ciorne gata`}
            {translating > 0 && `, ${translating} se ${translating === 1 ? "traduce" : "traduc"}`}; nimic trimis.
          </span>
          {preview && (
            <Button size="sm" variant={picker.chosen.length ? "secondary" : "primary"} className="h-8 px-2.5 text-xs" onClick={() => preview(dealId)}>
              <Eye className="size-3.5" aria-hidden />
              Verifică și trimite
            </Button>
          )}
        </div>
      )}
      {picker.options.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <PickAll picker={picker} options={all} label="Toți" />
          {children}
          <span className="flex-1 text-right text-xs text-[var(--color-ink-700)]">{requests > 0 && sites > 0 && `și caut prețul pe ${sitesText(sites)}`}</span>
          <Button size="sm" variant={picker.chosen.length ? "primary" : "secondary"} className="h-8 px-2.5 text-xs" disabled={!picker.chosen.length || picker.busy} onClick={() => void picker.run()}>
            {picker.busy ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <Plus className="size-3.5" aria-hidden />}
            {requests ? `Pregătește ${requestsText(requests)}` : sites ? `Caută prețul pe ${sitesText(sites)}` : "Bifează furnizorii"}
          </Button>
        </div>
      )}
      {picker.note && <p role="status" className="text-xs text-[var(--color-ink-700)]">{picker.note}</p>}
      {picker.error && <p role="alert" className="text-xs text-[var(--color-danger)]">{picker.error}</p>}
    </div>
  );
}
