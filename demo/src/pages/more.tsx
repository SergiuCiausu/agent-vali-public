import { ChevronRight } from "lucide-react";
import { SectionHeader } from "@agent-vali/ui";
import { useI18n } from "../i18n";
import { MORE_ITEMS, NAV, TAB_KEYS } from "../nav";

/** The real app's "Mai mult" page: everything not in the mobile tab bar. */
export function MorePage() {
  const { t } = useI18n();
  const items = [...NAV.filter((n) => !TAB_KEYS.includes(n.key)), ...MORE_ITEMS];
  return (
    <>
      <SectionHeader title={t({ en: "More", ro: "Mai mult" })} />
      <ul className="space-y-2">
        {items.map(({ key, href, label, icon: Icon }) => (
          <li key={key}>
            <a
              href={href}
              className="group flex items-center gap-4 rounded-[var(--radius-lg)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] p-4 transition-colors hover:border-[var(--color-brand-400)]"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-md)] bg-[var(--color-brand-50)] text-[var(--color-brand-600)]">
                <Icon size={18} aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{t(label)}</span>
              <ChevronRight size={18} aria-hidden className="shrink-0 text-[var(--color-ink-400)] transition-colors group-hover:text-[var(--color-brand-500)]" />
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
