import { SectionHeader } from "@agent-vali/ui";
import { useI18n } from "../i18n";
import { DEMO_TODAY } from "../data/azi";
import { AziView } from "../components/azi/azi-view";
import { longDay } from "../components/azi/dates";
import { OutreachToday } from "../components/azi/outreach-today";
import { PipelineToday } from "../components/azi/pipeline-today";

/**
 * Azi, the real app's home (apps/web app/(app)/dashboard/page.tsx): the long date, what waits
 * on each opportunity, the to-dos, the next 7 days, then today's prospecting.
 */
export function Dashboard() {
  const { t, lang } = useI18n();
  return (
    <>
      <SectionHeader
        eyebrow={longDay(DEMO_TODAY, lang)}
        title={t({ en: "Today", ro: "Azi" })}
        meta={
          <span className="text-sm text-[var(--color-ink-500)]">
            {t({ en: "Signed in as ", ro: "Conectat ca " })}
            <span className="font-medium text-[var(--color-ink-900)]">vali@demo.example.com</span>
            {t({ en: ". You see only the opportunities you own.", ro: ". Vezi doar oportunitățile al căror proprietar ești." })}
          </span>
        }
      />
      <AziView />
      <section aria-label={t({ en: "Prospecting", ro: "Prospectare" })} className="mt-10">
        <h2 className="text-[15px] font-semibold text-[var(--color-ink-900)]">{t({ en: "Prospecting", ro: "Prospectare" })}</h2>
        <PipelineToday />
        <OutreachToday title="Outreach" />
      </section>
    </>
  );
}
