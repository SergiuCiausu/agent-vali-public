import { useState } from "react";
import { Phone, Send, ThumbsDown, ThumbsUp } from "lucide-react";
import { Button, PopupDialog, StatusPill, type StatusTone } from "@agent-vali/ui";
import { useI18n, type Bi } from "../../i18n";
import { DEMO_TODAY, logEvent, moveDeal, updateDeal, type ClientReply, type Deal } from "../../data/deals";
import { area, DoneLine, field, label, useFmt } from "./kit";
import { Details } from "./quotes-panel";

const LABEL: Record<ClientReply["label"], { text: Bi; tone: StatusTone }> = {
  yes: { text: { en: "Accepts", ro: "Acceptă" }, tone: "ok" },
  no: { text: { en: "Refuses", ro: "Refuză" }, tone: "danger" },
  question: { text: { en: "Question", ro: "Întrebare" }, tone: "warn" },
  other: { text: { en: "Something else", ro: "Altceva" }, tone: "neutral" },
};

/** Mirrors the real components/deals/client-panel.tsx: follow-ups, the client's replies, the decision. */
export function ClientPanel({ deal }: { deal: Deal }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState<"yes" | "no" | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const c = deal.followUp;
  if (!c) return null;
  const canDecide = deal.stage === "Ofertă trimisă" || deal.stage === "Follow-Up";

  const confirmReply = (id: string, l: ClientReply["label"]) =>
    updateDeal(deal.id, (d) => (d.followUp ? { ...d, followUp: { ...d.followUp, replies: d.followUp.replies.map((r) => (r.id === id ? { ...r, label: l, confirmed: true } : r)) } } : d));

  return (
    <section className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-sm)]" aria-labelledby="client-h">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="client-h" className="text-sm font-semibold text-[var(--color-ink-900)]">
          {t({ en: "The client", ro: "Clientul" })}
        </h2>
        <span className="font-mono text-xs text-[var(--color-ink-500)]">
          follow-up {c.count}/{c.max}
        </span>
      </header>
      <p className="mt-1 text-sm text-[var(--color-ink-700)]">{t(c.status)}</p>

      {c.replies.length > 0 && (
        <ul className="mt-4 flex flex-col gap-3">
          {c.replies.map((r) => (
            <ReplyCard
              key={r.id}
              r={r}
              open={!r.confirmed && canDecide}
              onYes={() => setAsking("yes")}
              onNo={() => setAsking("no")}
              onOther={(l) => {
                confirmReply(r.id, l);
                setDone(l === "question" ? t({ en: "An answer is ready below.", ro: "Am pregătit un răspuns mai jos." }) : t({ en: "The follow-ups go on.", ro: "Follow-up-urile continuă." }));
              }}
            />
          ))}
        </ul>
      )}

      {c.draft && canDecide && <DraftEditor deal={deal} onSent={setDone} />}

      {canDecide && (
        <div className="mt-5 flex flex-col gap-2 border-t border-[var(--color-ink-100)] pt-4">
          <h3 className="text-xs font-semibold tracking-wide text-[var(--color-ink-500)] uppercase">{t({ en: "Other than by email", ro: "Altfel decât pe email" })}</h3>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                updateDeal(deal.id, (d) => (d.followUp ? logEvent({ ...d, followUp: { ...d.followUp, count: Math.min(d.followUp.max, d.followUp.count + 1), draft: null } }, "Follow-up done by phone", "Follow-up făcut la telefon") : d));
                setDone(t({ en: "Follow-up counted; the clock started again.", ro: "Am numărat follow-up-ul; ceasul a pornit din nou." }));
              }}
            >
              <Phone className="size-4" aria-hidden /> {c.draft ? t({ en: "I did the follow-up by phone", ro: "Am făcut follow-up-ul la telefon" }) : t({ en: "I talked to the client (follow-up)", ro: "Am vorbit cu clientul (follow-up)" })}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAsking("yes")}>
              <ThumbsUp className="size-4" aria-hidden /> {t({ en: "Confirmed", ro: "A confirmat" })}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAsking("no")}>
              <ThumbsDown className="size-4" aria-hidden /> {t({ en: "Refused", ro: "A refuzat" })}
            </Button>
          </div>
        </div>
      )}

      <DoneLine text={done} />

      {c.sent.length > 0 && (
        <div className="mt-5 border-t border-[var(--color-ink-100)] pt-3">
          <h3 className="text-xs font-semibold tracking-wide text-[var(--color-ink-500)] uppercase">{t({ en: "Sent after the offer", ro: "Trimise după ofertă" })}</h3>
          <SentList deal={deal} />
        </div>
      )}

      {asking && (
        <PopupDialog
          title={asking === "yes" ? t({ en: "Move the opportunity to “Order confirmed”?", ro: "Mut oportunitatea în Comandă confirmată?" }) : t({ en: "Move the opportunity to “Offer lost”?", ro: "Mut oportunitatea în Ofertă pierdută?" })}
          onClose={() => setAsking(null)}
          footer={
            <>
              <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>
                {t({ en: "No", ro: "Nu" })}
              </Button>
              <Button
                size="sm"
                variant={asking === "yes" ? "primary" : "danger"}
                onClick={() => {
                  for (const r of c.replies) if (!r.confirmed) confirmReply(r.id, asking);
                  moveDeal(deal.id, asking === "yes" ? "Comandă confirmată" : "Ofertă pierdută");
                  setAsking(null);
                }}
              >
                {t({ en: "Yes, move it", ro: "Da, mută" })}
              </Button>
            </>
          }
        >
          <p>
            {asking === "yes"
              ? t({ en: "The client said yes: the orders to the suppliers come next.", ro: "Clientul a spus da: urmează comenzile la furnizori." })
              : t({ en: "The follow-ups stop.", ro: "Follow-up-urile se opresc." })}
          </p>
        </PopupDialog>
      )}
    </section>
  );
}

function ReplyCard({ r, open, onYes, onNo, onOther }: { r: ClientReply; open: boolean; onYes: () => void; onNo: () => void; onOther: (l: "question" | "other") => void }) {
  const f = useFmt();
  const { t } = f;
  const proposed = !r.confirmed ? r.label : null;
  const variant = (l: ClientReply["label"]) => (proposed === l ? "primary" : "secondary");
  return (
    <li className="rounded-[var(--radius-md)] border border-[var(--color-ink-100)] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-[var(--color-ink-900)]">{r.from}</span>
        <span className="text-xs text-[var(--color-ink-500)]">{f.at(r.at)}</span>
        <StatusPill tone={LABEL[r.label].tone}>{r.confirmed ? t(LABEL[r.label].text) : `${t({ en: "Proposed", ro: "Propus" })}: ${t(LABEL[r.label].text)}`}</StatusPill>
      </div>
      <p className="mt-1 text-sm text-[var(--color-ink-700)]">{r.subject}</p>
      <p className="mt-1 text-sm text-[var(--color-ink-900)]">{t(r.summary)}</p>
      <Details label={t({ en: "The email's text", ro: "Textul emailului" })}>{t(r.text)}</Details>
      {open && (
        <div className="mt-3 flex flex-col gap-2">
          <p className="text-xs text-[var(--color-ink-500)]">{t({ en: "What does the client say?", ro: "Ce spune clientul?" })}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={variant("yes")} onClick={onYes}>
              <ThumbsUp className="size-4" aria-hidden /> {t({ en: "Accepts the offer", ro: "Acceptă oferta" })}
            </Button>
            <Button size="sm" variant={variant("no")} onClick={onNo}>
              <ThumbsDown className="size-4" aria-hidden /> {t({ en: "Refuses", ro: "Refuză" })}
            </Button>
            <Button size="sm" variant={variant("question")} onClick={() => onOther("question")}>
              {t({ en: "Question / counter-offer", ro: "Întrebare / contraofertă" })}
            </Button>
            <Button size="sm" variant={variant("other")} onClick={() => onOther("other")}>
              {t({ en: "Something else", ro: "Altceva" })}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

function DraftEditor({ deal, onSent }: { deal: Deal; onSent: (s: string) => void }) {
  const { t } = useI18n();
  const d = deal.followUp!.draft!;
  const [form, setForm] = useState({ to: d.to, toName: d.toName, subject: d.subject, body: t(d.body) });
  const [confirming, setConfirming] = useState(false);
  const send = () => {
    updateDeal(deal.id, (x) => {
      const c = x.followUp!;
      const next = {
        ...x,
        followUp: {
          ...c,
          count: c.count + 1,
          draft: null,
          status: { en: "Sent. The next follow-up comes in 3 working days if the client doesn't reply.", ro: "Trimis. Următorul follow-up vine în 3 zile lucrătoare, dacă clientul nu răspunde." },
          sent: [...c.sent, { id: `f${c.count + 1}`, title: { en: `Follow-up ${d.n}`, ro: `Follow-up ${d.n}` }, subject: form.subject, at: `${DEMO_TODAY} ${new Date().toTimeString().slice(0, 5)}`, source: { en: "from the app", ro: "din aplicație" } }],
        },
      };
      return logEvent(next, `Follow-up ${d.n} sent (demo: nothing left)`, `Follow-up ${d.n} trimis (demo: nu pleacă nimic)`);
    });
    setConfirming(false);
    onSent(t({ en: "Sent. In the demo no email leaves.", ro: "Trimis. În demo nu pleacă niciun email." }));
  };
  return (
    <div className="mt-5 flex flex-col gap-3 border-t border-[var(--color-ink-100)] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--color-ink-900)]">Follow-up {d.n}</h3>
        <span className="text-xs text-[var(--color-ink-500)]">{t({ en: "From the template", ro: "Din șablon" })}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className={label}>{t({ en: "To (email)", ro: "Către (email)" })}</span>
          <input className={field} type="email" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={label}>{t({ en: "Name", ro: "Nume" })}</span>
          <input className={field} value={form.toName} onChange={(e) => setForm({ ...form, toName: e.target.value })} />
        </label>
      </div>
      <label className="flex flex-col gap-1">
        <span className={label}>{t({ en: "Subject", ro: "Subiect" })}</span>
        <input className={field} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>{t({ en: "Text", ro: "Text" })}</span>
        <textarea className={`${area} min-h-48`} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button className="ml-auto" disabled={!form.to} onClick={() => setConfirming(true)}>
          <Send className="size-4" aria-hidden />
          {t({ en: "Send", ro: "Trimite" })}
        </Button>
      </div>
      {confirming && (
        <PopupDialog
          title={t({ en: `Send “${form.subject}” to ${form.toName} <${form.to}>?`, ro: `Trimit „${form.subject}” către ${form.toName} <${form.to}>?` })}
          onClose={() => setConfirming(false)}
          footer={
            <>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                {t({ en: "No", ro: "Nu" })}
              </Button>
              <Button size="sm" onClick={send}>
                <Send className="size-4" aria-hidden />
                {t({ en: "Yes, send", ro: "Da, trimite" })}
              </Button>
            </>
          }
        >
          <p>{t({ en: "In the demo nothing leaves; the follow-up is counted.", ro: "În demo nu pleacă nimic; follow-up-ul se numără." })}</p>
        </PopupDialog>
      )}
    </div>
  );
}

function SentList({ deal }: { deal: Deal }) {
  const f = useFmt();
  const { t } = f;
  return (
    <ul className="mt-2 flex flex-col divide-y divide-[var(--color-ink-100)] text-sm">
      {deal.followUp!.sent.map((s) => (
        <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5">
          <span className="font-medium text-[var(--color-ink-900)]">{t(s.title)}</span>
          <span className="min-w-0 flex-1 truncate text-[var(--color-ink-700)]" title={s.subject}>
            {s.subject}
          </span>
          <span className="text-xs text-[var(--color-ink-500)]">
            {f.at(s.at)} · {t(s.source)}
          </span>
        </li>
      ))}
    </ul>
  );
}
