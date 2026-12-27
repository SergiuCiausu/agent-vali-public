import { useState } from "react";
import { Globe, Mail, MessageCircle, Phone, Plus, Send, Sparkles, Trash2, type LucideIcon } from "lucide-react";
import { Button, cn, StatusPill, type StatusTone } from "@agent-vali/ui";
import { kindSummary } from "@core/need_items";
import { rfqEmailTemplate } from "@core/rfq_text";
import { useI18n, type Bi } from "../../i18n";
import { SELLER } from "../../data/agent";
import { DEMO_TODAY, logEvent, stageIndex, STAGE_LABEL, supplier, SUPPLIERS, updateDeal, type Channel, type Deal, type DealItem, type Rfq, type RfqStatus } from "../../data/deals";
import { Box, field, label, useFmt } from "./kit";

const STATUS: Record<RfqStatus, { label: Bi; tone: StatusTone }> = {
  draft: { label: { en: "Draft", ro: "Ciornă" }, tone: "neutral" },
  sent: { label: { en: "Sent", ro: "Trimisă" }, tone: "ok" },
  answered: { label: { en: "Replied", ro: "A răspuns" }, tone: "ok" },
  declined: { label: { en: "Declined", ro: "A refuzat" }, tone: "neutral" },
  no_reply: { label: { en: "No reply", ro: "Fără răspuns" }, tone: "neutral" },
};

const CHANNEL_ICON: Record<Channel, LucideIcon> = { email: Mail, phone: Phone, whatsapp: MessageCircle, web: Globe };
export const CHANNEL_LABEL: Record<Channel, Bi> = {
  email: { en: "Email", ro: "Email" },
  phone: { en: "Phone", ro: "Telefon" },
  whatsapp: { en: "WhatsApp", ro: "WhatsApp" },
  web: { en: "Website", ro: "Site" },
};

function kinds(items: DealItem[], lang: "en" | "ro"): string {
  if (lang === "ro") return kindSummary(items);
  const eq = items.filter((i) => i.kind === "equipment").length;
  const pc = items.length - eq;
  return [pc ? `${pc} ${pc === 1 ? "piece" : "pieces"}` : null, eq ? `${eq} equipment` : null].filter(Boolean).join(" · ");
}

/** Mirrors the real components/deals/need-panel.tsx: the need split into pieces, then the quote requests. */
export function NeedPanel({ deal }: { deal: Deal }) {
  if (deal.items.length === 0 && deal.rfqs.length === 0 && deal.stage !== "Nevoi identificate") return null;
  return (
    <div className="flex flex-col gap-4">
      <ItemsSection key={deal.items.map((i) => i.id).join(",")} deal={deal} />
      {deal.items.length > 0 && <RequestsSection deal={deal} />}
    </div>
  );
}

// ---------------------------------------------------------------- pieces

type Draft = { id: string; kind: DealItem["kind"]; description: string; qty: string; unit: string; brand: string; category: string; specs: string; components: string[] };
const toDraft = (i: DealItem): Draft => ({
  id: i.id, kind: i.kind, description: i.description, qty: i.qty === null ? "" : String(i.qty).replace(".", ","), unit: i.unit ?? "", brand: i.brand ?? "", category: i.category ?? "", specs: i.specs ?? "", components: i.components,
});
let newId = 0;

function ItemsSection({ deal }: { deal: Deal }) {
  const { t, lang } = useI18n();
  const locked = deal.rfqs.some((r) => r.status !== "draft") || stageIndex(deal.stage) >= 2 || deal.stage === "Ofertă pierdută" || !!deal.owner;
  const [rows, setRows] = useState<Draft[]>(() => deal.items.map(toDraft));
  const [dirty, setDirty] = useState(false);
  const set = (i: number, patch: Partial<Draft>) => {
    setRows((all) => all.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    setDirty(true);
  };
  const save = () => {
    updateDeal(deal.id, (d) => ({
      ...d,
      items: rows
        .filter((r) => r.description.trim())
        .map((r) => ({
          id: r.id, kind: r.kind, description: r.description.trim(), qty: r.qty.trim() ? Number(r.qty.replace(",", ".")) || null : null, unit: r.unit || null,
          brand: r.brand || null, category: r.category || null, specs: r.specs || null, components: r.kind === "equipment" ? r.components : [],
        })),
    }));
    setDirty(false);
  };

  return (
    <Box title={deal.items.length ? `${t({ en: "What suppliers are asked for", ro: "Ce se cere furnizorilor" })}: ${kinds(deal.items, lang)}` : t({ en: "Pieces and equipment", ro: "Piese și echipamente" })}>
      {rows.length === 0 && <p className="text-sm text-[var(--color-ink-500)]">{t({ en: "No pieces yet: add them by hand.", ro: "Nicio piesă încă: adaugă piesele de mână." })}</p>}
      <ol className="flex flex-col gap-3">
        {rows.map((r, i) => (
          <li key={r.id} className={cn("grid gap-2 rounded-[var(--radius-md)] border p-3 sm:grid-cols-6", r.kind === "equipment" ? "border-[var(--color-brand-200)]" : "border-[var(--color-ink-100)]")}>
            <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-6">
              <span className="text-xs font-semibold text-[var(--color-ink-700)]">
                {r.kind === "equipment"
                  ? t({ en: `Equipment ${i + 1}: complete, from a single supplier, one price`, ro: `Echipamentul ${i + 1}: complet, de la un singur furnizor, un singur preț` })
                  : t({ en: `Piece ${i + 1}`, ro: `Piesa ${i + 1}` })}
              </span>
              {!locked && (
                <Button size="sm" variant="ghost" aria-label={t({ en: `Remove piece ${i + 1}`, ro: `Scoate piesa ${i + 1}` })} onClick={() => { setRows((all) => all.filter((_, j) => j !== i)); setDirty(true); }}>
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              )}
            </div>
            <label className="flex flex-col gap-1 sm:col-span-3">
              <span className={label}>{r.kind === "equipment" ? t({ en: "Equipment", ro: "Echipament" }) : t({ en: "Description", ro: "Descriere" })}</span>
              <input className={field} value={r.description} disabled={locked} maxLength={300} onChange={(e) => set(i, { description: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1">
              <span className={label}>{t({ en: "Quantity", ro: "Cantitate" })}</span>
              <input className={cn(field, "font-mono")} inputMode="decimal" value={r.qty} disabled={locked} onChange={(e) => set(i, { qty: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1">
              <span className={label}>{t({ en: "Unit", ro: "Unitate" })}</span>
              <input className={field} value={r.unit} disabled={locked} maxLength={20} onChange={(e) => set(i, { unit: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1">
              <span className={label}>{t({ en: "Brand", ro: "Marcă" })}</span>
              <input className={field} value={r.brand} disabled={locked} maxLength={80} onChange={(e) => set(i, { brand: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className={label}>{t({ en: "Category", ro: "Categorie" })}</span>
              <input className={field} value={r.category} disabled={locked} maxLength={80} onChange={(e) => set(i, { category: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-3">
              <span className={label}>{t({ en: "Specifications", ro: "Specificații" })}</span>
              <input className={field} value={r.specs} disabled={locked} maxLength={1000} onChange={(e) => set(i, { specs: e.target.value })} />
            </label>
            {r.kind === "equipment" && r.components.length > 0 && (
              <p className="text-xs text-[var(--color-ink-500)] sm:col-span-6">
                {t({ en: "Made of: ", ro: "Componență: " })}
                {r.components.join("; ")}
              </p>
            )}
          </li>
        ))}
      </ol>
      {!locked && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={() => { setRows((all) => [...all, { id: `new-${++newId}`, kind: "piece", description: "", qty: "", unit: "buc", brand: "", category: "", specs: "", components: [] }]); setDirty(true); }}>
            <Plus className="size-4" aria-hidden />
            {t({ en: "Add piece", ro: "Adaugă piesă" })}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => { setRows((all) => [...all, { id: `new-${++newId}`, kind: "equipment", description: "", qty: "1", unit: "buc", brand: "", category: "", specs: "", components: [] }]); setDirty(true); }}>
            <Plus className="size-4" aria-hidden />
            {t({ en: "Add equipment", ro: "Adaugă echipament" })}
          </Button>
          {dirty && (
            <Button size="sm" onClick={save}>
              {t({ en: "Save", ro: "Salvează" })}
            </Button>
          )}
        </div>
      )}
      {locked && deal.rfqs.length > 0 && <p className="mt-3 text-xs text-[var(--color-ink-500)]">{t({ en: "The requests went out, so the pieces and equipment stay as they are.", ro: "Cererile au plecat, deci piesele și echipamentele rămân cum sunt." })}</p>}
    </Box>
  );
}

// ---------------------------------------------------------------- requests

/** Suppliers from the list whose categories cover the deal's pieces, as the app proposes them. */
function propose(d: Deal): Rfq[] {
  const out: Rfq[] = [];
  for (const s of SUPPLIERS) {
    const items = d.items.filter((i) => i.category && s.categories.includes(i.category));
    if (!items.length || d.rfqs.some((r) => r.providerId === s.id)) continue;
    const mail = rfqEmailTemplate({
      supplierName: s.name,
      contactPerson: s.contact,
      items: items.map((i) => ({
        description: i.description, qty: i.qty, unit: i.unit, specs: i.specs, kind: i.kind,
        components: i.components.map((c) => ({ description: c, qty: null, unit: null, specs: null })),
      })),
      senderName: SELLER.name,
      deliveryPlace: d.address,
      replyByText: null,
    });
    out.push({ id: `${d.id}-rfq-${s.id}`, providerId: s.id, provider: s.name, channel: s.preferred, status: "draft", sentDay: null, itemIds: items.map((i) => i.id), subject: mail.subject, body: mail.body });
  }
  return out;
}

function RequestsSection({ deal }: { deal: Deal }) {
  const { t } = useI18n();
  const [info, setInfo] = useState<string | null>(null);
  const drafts = deal.rfqs.filter((r) => r.status === "draft");
  const emails = drafts.filter((r) => r.channel === "email");
  const canPropose = !deal.owner && stageIndex(deal.stage) >= 0 && stageIndex(deal.stage) <= 1;

  const onPropose = () => {
    // Drafts are proposed again from scratch; requests that left stay.
    const kept = deal.rfqs.filter((r) => r.status !== "draft");
    const next = propose({ ...deal, rfqs: kept });
    updateDeal(deal.id, (d) => ({ ...d, rfqs: [...kept, ...next] }));
    setInfo(
      next.length
        ? t({ en: `${next.length} ${next.length === 1 ? "request" : "requests"} proposed.`, ro: `${next.length} ${next.length === 1 ? "cerere propusă" : "cereri propuse"}.` })
        : t({ en: "No matching supplier in the list. Add one by hand.", ro: "Niciun furnizor potrivit în listă. Adaugă unul de mână." }),
    );
  };

  const onSend = () => {
    updateDeal(deal.id, (d) => {
      const sent = { ...d, rfqs: d.rfqs.map((r) => (r.status === "draft" ? { ...r, status: "sent" as const, sentDay: DEMO_TODAY } : r)) };
      const moved = d.stage === "Nevoi identificate" ? { ...sent, stage: "Cere ofertă furnizor" as const, stageEntered: DEMO_TODAY, status: "waiting_quotes" as const } : sent;
      const logged = logEvent(moved, `Quote requests sent to ${drafts.length} suppliers (demo: nothing left)`, `Cereri de ofertă trimise la ${drafts.length} furnizori (demo: nu pleacă nimic)`);
      return moved.stage !== d.stage ? logEvent(logged, `Moved to “${STAGE_LABEL["Cere ofertă furnizor"].en}”`, "Mutată în „Cere ofertă furnizor”", "Agent Vali") : logged;
    });
    setInfo(t({ en: "Sent. In the demo no email leaves.", ro: "Trimise. În demo nu pleacă niciun email." }));
  };

  return (
    <Box
      title={`${t({ en: "Quote requests", ro: "Cereri de ofertă" })}${deal.rfqs.length ? ` (${deal.rfqs.length})` : ""}`}
      actions={
        canPropose && (
          <Button size="sm" variant="ghost" onClick={onPropose}>
            <Sparkles className="size-4" aria-hidden />
            {deal.rfqs.length ? t({ en: "Propose again", ro: "Propune din nou" }) : t({ en: "Propose suppliers", ro: "Propune furnizori" })}
          </Button>
        )
      }
    >
      {deal.rfqs.length === 0 ? (
        <p className="text-sm text-[var(--color-ink-500)]">
          {t({ en: "Press “Propose suppliers”: the app picks from the supplier list by category and brand.", ro: "Apasă „Propune furnizori”: aplicația alege din lista de furnizori după categorie și marcă." })}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {deal.rfqs.map((r) => (
            <RequestCard key={r.id} deal={deal} r={r} />
          ))}
        </ul>
      )}
      {drafts.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[var(--color-ink-100)] pt-4">
          <Button onClick={onSend}>
            <Send className="size-4" aria-hidden />
            {emails.length
              ? t({ en: `Check and send the requests (${emails.length} email${emails.length === 1 ? "" : "s"})`, ro: `Verifică și trimite cererile (${emails.length} email${emails.length === 1 ? "" : "uri"})` })
              : t({ en: "Check the contact tasks", ro: "Verifică sarcinile de contact" })}
          </Button>
          <p className="text-xs text-[var(--color-ink-500)]">
            {t({
              en: "The emails leave from your address and stay in the opportunity's history. The opportunity moves to “Ask suppliers”.",
              ro: "Emailurile pleacă de pe adresa ta și rămân în istoricul oportunității. Oportunitatea trece în „Cere ofertă furnizor”.",
            })}
          </p>
        </div>
      )}
      {info && (
        <p role="status" className="mt-3 rounded-[var(--radius-md)] bg-[var(--color-ok-tint)] px-3 py-2 text-sm text-[var(--color-ink-900)]">
          {info}
        </p>
      )}
    </Box>
  );
}

function RequestCard({ deal, r }: { deal: Deal; r: Rfq }) {
  const f = useFmt();
  const { t } = f;
  const s = supplier(r.providerId);
  const Icon = CHANNEL_ICON[r.channel];
  const editable = r.status === "draft";
  const names = r.itemIds.map((id) => deal.items.find((i) => i.id === id)).filter((i): i is DealItem => !!i);
  const setRfq = (patch: Partial<Rfq>) => updateDeal(deal.id, (d) => ({ ...d, rfqs: d.rfqs.map((x) => (x.id === r.id ? { ...x, ...patch } : x)) }));
  return (
    <li className="rounded-[var(--radius-md)] border border-[var(--color-ink-100)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="size-4 shrink-0 text-[var(--color-ink-500)]" aria-hidden />
          <span className="truncate text-sm font-semibold text-[var(--color-ink-900)]">{r.provider}</span>
          <StatusPill tone={STATUS[r.status].tone}>{t(STATUS[r.status].label)}</StatusPill>
        </div>
        {editable && (
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1">
              <span className="sr-only">{t({ en: "Channel", ro: "Canal" })}</span>
              <select className={cn(field, "h-9")} value={r.channel} onChange={(e) => setRfq({ channel: e.target.value as Channel })}>
                {(["email", "phone", "whatsapp", "web"] as const).map((c) => (
                  <option key={c} value={c}>
                    {t(CHANNEL_LABEL[c])}
                    {c === s?.preferred ? t({ en: " (preferred)", ro: " (preferat)" }) : ""}
                  </option>
                ))}
              </select>
            </label>
            <Button size="sm" variant="ghost" aria-label={t({ en: `Remove ${r.provider}`, ro: `Scoate ${r.provider}` })} onClick={() => updateDeal(deal.id, (d) => ({ ...d, rfqs: d.rfqs.filter((x) => x.id !== r.id) }))}>
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        )}
      </div>
      <p className="mt-1 text-xs text-[var(--color-ink-500)]">
        {names.map((it, k) => (
          <span key={it.id}>
            {k > 0 && " · "}
            {it.description}
            {it.kind === "equipment" && <span className="font-medium text-[var(--color-brand-700)]"> ({t({ en: "complete equipment", ro: "echipament complet" })})</span>}
          </span>
        ))}
      </p>
      {r.sentDay && (
        <p className="mt-1 text-xs text-[var(--color-ink-500)]">
          {r.channel === "web" ? t({ en: "Done", ro: "Gata" }) : t({ en: "Sent", ro: "Trimisă" })} <span className="font-mono">{f.day(r.sentDay)}</span>
        </p>
      )}
      {editable && r.channel === "email" && (
        <div className="mt-3 flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className={label}>{t({ en: "To", ro: "Către" })}</span>
            <input className={field} value={s?.email ?? ""} disabled />
          </label>
          <label className="flex flex-col gap-1">
            <span className={label}>{t({ en: "Subject", ro: "Subiect" })}</span>
            <input className={field} value={r.subject ?? ""} onChange={(e) => setRfq({ subject: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className={label}>{t({ en: "Text (written by the app's template, in Romanian)", ro: "Text" })}</span>
            <textarea className="min-h-48 w-full rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink-900)] focus:border-[var(--color-brand-500)] focus:outline-none" value={r.body ?? ""} onChange={(e) => setRfq({ body: e.target.value })} />
          </label>
        </div>
      )}
      {editable && r.channel !== "email" && (
        <p className="mt-2 text-xs text-[var(--color-ink-500)]">
          {r.channel === "web"
            ? t({ en: "You look the price up on the supplier's site; the app saves it here.", ro: "Cauți prețul pe site-ul furnizorului; aplicația îl salvează aici." })
            : t({ en: `You get a task today: ${t(CHANNEL_LABEL[r.channel]).toLowerCase()} ${s?.phone ?? ""}.`, ro: `Primești o sarcină azi: ${t(CHANNEL_LABEL[r.channel]).toLowerCase()} ${s?.phone ?? ""}.` })}
        </p>
      )}
    </li>
  );
}
