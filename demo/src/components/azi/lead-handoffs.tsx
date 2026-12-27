import { useState } from "react";
import { Check, Handshake, X } from "lucide-react";
import { Button, PopupDialog } from "@agent-vali/ui";
import { useI18n } from "../../i18n";
import { href } from "../../router";
import { HANDOFFS, type Handoff } from "../../data/azi";

/**
 * "Leaduri primite" on Azi: leads handed over from prospecting, each accepted (it becomes
 * an opportunity in "Nevoi identificate") or declined with a reason. Kept in memory only.
 */
export function LeadHandoffs() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="leaduri" className="rounded-[var(--radius-lg)] border border-[var(--color-brand-200)] bg-[var(--color-surface)] p-4">
      <h2 id="leaduri" className="flex items-center gap-2 text-sm font-semibold text-[var(--color-ink-900)]">
        <Handshake className="size-4 text-[var(--color-brand-600)]" aria-hidden />
        {t({ en: "Leads received", ro: "Leaduri primite" })}
        <span className="font-mono text-xs font-normal text-[var(--color-ink-500)]">{HANDOFFS.length}</span>
      </h2>
      <p className="mt-1 text-xs text-[var(--color-ink-500)]">
        {t({
          en: "Sent from prospecting. Once accepted, it becomes an opportunity in “Needs identified”.",
          ro: "Trimise din prospectare. Acceptat, devine oportunitate în „Nevoi identificate”.",
        })}
      </p>
      <ul className="mt-2 flex flex-col divide-y divide-[var(--color-ink-100)]">
        {HANDOFFS.map((h) => (
          <HandoffRow key={h.id} h={h} />
        ))}
      </ul>
    </section>
  );
}

function HandoffRow({ h }: { h: Handoff }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState<null | "accept" | "decline">(null);
  const [reason, setReason] = useState("");
  const [done, setDone] = useState<null | "accepted" | "declined">(null);
  const company = h.lead.name;

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium text-[var(--color-ink-900)]">
          <a href={href.lead(h.lead.id)} className="hover:text-[var(--color-brand-700)]">
            {company}
          </a>
          {h.updated && <span className="ml-2 text-xs font-normal text-[var(--color-brand-700)]">{t({ en: "Context updated", ro: "Context actualizat" })}</span>}
        </p>
        <p className="text-xs text-[var(--color-ink-700)]">
          {h.needs === 1 ? t({ en: "1 need", ro: "o nevoie" }) : t({ en: `${h.needs} needs`, ro: `${h.needs} nevoi` })}: {t(h.needsText)}
        </p>
        <p className="font-mono text-xs text-[var(--color-ink-500)]">
          {h.from} · {t(h.at)}
        </p>
        {done === "accepted" && (
          <p className="mt-1 text-xs text-[var(--color-ok)]">
            {t({ en: "Accepted: ", ro: "Acceptat: " })}
            <a href={href.deals} className="hover:underline">
              {company}
            </a>
          </p>
        )}
        {done === "declined" && <p className="mt-1 text-xs text-[var(--color-ink-500)]">{t({ en: "Declined.", ro: "Refuzat." })}</p>}
      </div>
      {!done && (
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => setAsking("decline")}>
            <X className="size-4" aria-hidden />
            {t({ en: "Decline", ro: "Refuză" })}
          </Button>
          <Button size="sm" onClick={() => setAsking("accept")}>
            <Check className="size-4" aria-hidden />
            {t({ en: "Accept", ro: "Acceptă" })}
          </Button>
        </div>
      )}

      {asking === "accept" && (
        <PopupDialog
          title={t({ en: `Accept the lead ${company}?`, ro: `Accept lead-ul ${company}?` })}
          onClose={() => setAsking(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setAsking(null)}>
                {t({ en: "Cancel", ro: "Renunță" })}
              </Button>
              <Button
                onClick={() => {
                  setDone("accepted");
                  setAsking(null);
                }}
              >
                {t({ en: "Accept", ro: "Acceptă" })}
              </Button>
            </>
          }
        >
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-[var(--color-ink-500)]">{t({ en: "Company", ro: "Companie" })}</dt>
            <dd className="text-[var(--color-ink-900)]">{company}</dd>
            <dt className="text-[var(--color-ink-500)]">{t({ en: "Opportunity", ro: "Oportunitate" })}</dt>
            <dd className="text-[var(--color-ink-900)]">{t(h.needsText)}</dd>
            <dt className="text-[var(--color-ink-500)]">{t({ en: "Stage", ro: "Etapa" })}</dt>
            <dd className="text-[var(--color-ink-900)]">{t({ en: "Needs identified", ro: "Nevoi identificate" })}</dd>
          </dl>
        </PopupDialog>
      )}

      {asking === "decline" && (
        <PopupDialog
          title={t({ en: `Decline the lead ${company}?`, ro: `Refuz lead-ul ${company}?` })}
          onClose={() => setAsking(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setAsking(null)}>
                {t({ en: "Cancel", ro: "Renunță" })}
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setDone("declined");
                  setAsking(null);
                }}
              >
                {t({ en: "Decline", ro: "Refuză" })}
              </Button>
            </>
          }
        >
          <label className="flex flex-col gap-1 text-sm text-[var(--color-ink-700)]">
            {t({ en: "Why? The reason goes back to prospecting.", ro: "De ce? Motivul ajunge înapoi în prospectare." })}
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={500}
              className="rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] p-2 text-sm text-[var(--color-ink-900)]"
            />
          </label>
        </PopupDialog>
      )}
    </li>
  );
}
