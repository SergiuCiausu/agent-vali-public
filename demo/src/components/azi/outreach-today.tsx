import { useState } from "react";
import { BriefcaseBusiness, MessageCircle } from "lucide-react";
import { useI18n } from "../../i18n";
import { href } from "../../router";
import { MANUAL, MEETING_TYPE, MEETINGS, OUTREACH, REPLIES, REPLY_LABEL, type Manual, type Reply, type ReplyLabel } from "../../data/azi";
import { CardHeader, cardClass, LeadLink, pBtn } from "./prospect-ui";

/** Today's outreach work: what to review, send, confirm and close out. */
export function OutreachToday({ title }: { title: string }) {
  const { t } = useI18n();
  const n = OUTREACH;
  const todo = [
    { n: n.draftsToReview, label: n.draftsToReview === 1 ? t({ en: "draft to review", ro: "ciornă de verificat" }) : t({ en: "drafts to review", ro: "ciorne de verificat" }) },
    { n: n.followUpsDue, label: n.followUpsDue === 1 ? t({ en: "follow-up to send", ro: "follow-up de trimis" }) : t({ en: "follow-ups to send", ro: "follow-up-uri de trimis" }) },
  ].filter((x) => x.n > 0);

  return (
    <section className="mt-8 space-y-3" aria-labelledby="today-heading">
      <header className="flex items-center justify-between">
        <h2 id="today-heading" className="text-[14px] font-semibold text-[var(--color-ink-900)]">
          {title}
        </h2>
      </header>
      <ul className={`${cardClass} divide-y divide-[var(--color-ink-200)]`}>
        {todo.map((x) => (
          <li key={x.label} className="flex items-center justify-between gap-3 px-4 py-3 text-[13.5px] text-[var(--color-ink-900)]">
            <span>
              <span className="font-semibold tabular-nums">{x.n}</span> {x.label}
            </span>
            <a href={href.leads} className="shrink-0 text-[12px] font-medium text-[var(--color-brand-700)] hover:underline">
              {t({ en: "Open →", ro: "Deschide →" })}
            </a>
          </li>
        ))}
      </ul>
      <RepliesToConfirm />
      <ManualToSend />
      <MeetingOutcomes />
    </section>
  );
}

function RepliesToConfirm() {
  const { t } = useI18n();
  const [left, setLeft] = useState(REPLIES);
  if (left.length === 0) return null;
  return (
    <section className={cardClass} aria-label={t({ en: "Replies to confirm", ro: "Răspunsuri de confirmat" })}>
      <CardHeader title={t({ en: `Replies to confirm (${left.length})`, ro: `Răspunsuri de confirmat (${left.length})` })} />
      <ul className="divide-y divide-[var(--color-ink-200)]">
        {left.map((r) => (
          <ReplyRow key={r.id} reply={r} onDone={() => setLeft((l) => l.filter((x) => x.id !== r.id))} />
        ))}
      </ul>
    </section>
  );
}

function ReplyRow({ reply, onDone }: { reply: Reply; onDone: () => void }) {
  const { t } = useI18n();
  const [label, setLabel] = useState<ReplyLabel>(reply.proposed);
  return (
    <li className="grid gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <LeadLink lead={reply.lead} className="text-[13.5px]" />
        <span className="text-[13px] break-all text-[var(--color-ink-900)]">{reply.from}</span>
        <span className="text-[12px] text-[var(--color-ink-500)]">{t(reply.at)}</span>
        <span className="text-[12px] text-[var(--color-ink-700)]">
          Claude: {t(REPLY_LABEL[reply.proposed])}, {Math.round(reply.confidence * 100)}%
        </span>
      </div>
      <div className="text-[13px] break-words text-[var(--color-ink-900)]">{t(reply.subject)}</div>
      <div className="text-[12.5px] break-words whitespace-pre-line text-[var(--color-ink-700)]">{t(reply.excerpt)}</div>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t({ en: "What did they answer?", ro: "Ce a răspuns?" })}
          value={label}
          onChange={(e) => setLabel(e.target.value as ReplyLabel)}
          className="h-7 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-ink-300)] bg-[var(--color-surface)] px-2 text-[12px] text-[var(--color-ink-900)]"
        >
          {(Object.keys(REPLY_LABEL) as ReplyLabel[]).map((k) => (
            <option key={k} value={k}>
              {t(REPLY_LABEL[k])}
              {k === reply.proposed ? t({ en: " (suggestion)", ro: " (sugestie)" }) : ""}
            </option>
          ))}
        </select>
        <button type="button" className={pBtn("primary")} onClick={onDone}>
          {t({ en: "Confirm", ro: "Confirmă" })}
        </button>
        <button type="button" className={pBtn("ghost")} onClick={onDone}>
          {t({ en: "Not a real reply", ro: "Nu este răspuns real" })}
        </button>
      </div>
    </li>
  );
}

function ManualToSend() {
  const { t } = useI18n();
  return (
    <section id="de-trimis-manual" className={cardClass} aria-label={t({ en: "To send by hand today", ro: "De trimis manual azi" })}>
      <CardHeader title={t({ en: `To send by hand today (${MANUAL.length})`, ro: `De trimis manual azi (${MANUAL.length})` })} />
      <ul className="divide-y divide-[var(--color-ink-200)]">
        {MANUAL.map((r) => (
          <ManualRow key={r.id} r={r} />
        ))}
      </ul>
    </section>
  );
}

function ManualRow({ r }: { r: Manual }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [sent, setSent] = useState(false);
  const text = t(r.draft);
  const Icon = r.channel === "linkedin" ? BriefcaseBusiness : MessageCircle;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the text is on screen */
    }
  };
  if (sent) {
    return <li className="px-4 py-3 text-[12.5px] text-[var(--color-ink-700)]">{t({ en: `${r.contact}: marked as sent.`, ro: `${r.contact}: marcat ca trimis.` })}</li>;
  }
  return (
    <li className="grid gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--color-canvas)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-ink-900)]">
          <Icon size={12} aria-hidden />
          {r.channel === "linkedin" ? "LinkedIn" : "WhatsApp"}
        </span>
        <LeadLink lead={r.lead} />
        <span className="text-[var(--color-ink-500)]">· {r.contact}</span>
      </div>
      <p className="line-clamp-3 text-[12.5px] whitespace-pre-wrap text-[var(--color-ink-900)]">{text}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={pBtn("ghost")} onClick={() => void copy()}>
          {copied ? t({ en: "Copied", ro: "Copiat" }) : t({ en: "Copy the text", ro: "Copiază textul" })}
        </button>
        <button type="button" className={pBtn("secondary")} onClick={() => setSent(true)}>
          {t({ en: "Mark as sent", ro: "Marchează trimis" })}
        </button>
      </div>
    </li>
  );
}

function MeetingOutcomes() {
  const { t } = useI18n();
  const [done, setDone] = useState<string[]>([]);
  const left = MEETINGS.filter((m) => !done.includes(m.id));
  if (left.length === 0) return null;
  const mark = (id: string) => setDone((d) => [...d, id]);
  return (
    <section className={cardClass} aria-label={t({ en: "Meetings without an outcome", ro: "Întâlniri fără rezultat" })}>
      <CardHeader title={t({ en: `How did these meetings go? (${left.length})`, ro: `Cum au decurs aceste întâlniri? (${left.length})` })} />
      <ul className="divide-y divide-[var(--color-ink-200)]">
        {left.map((m) => (
          <li key={m.id} className="flex flex-col gap-2 px-4 py-3 md:flex-row md:items-center">
            <div className="min-w-0 flex-1 text-[13.5px] text-[var(--color-ink-900)]">
              <LeadLink lead={m.lead} className="break-words whitespace-normal" />
              {" · "}
              {t(MEETING_TYPE[m.type])}, {t(m.at)}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={pBtn("primary")} onClick={() => mark(m.id)}>
                {t({ en: "Took place", ro: "A avut loc" })}
              </button>
              <button type="button" className={pBtn("ghost")} onClick={() => mark(m.id)}>
                {t({ en: "No-show", ro: "Nu s-a prezentat" })}
              </button>
              <button type="button" className={pBtn("ghost")} onClick={() => mark(m.id)}>
                {t({ en: "Cancelled", ro: "Anulată" })}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
