import type { ReactNode } from "react";
import { Code2 } from "lucide-react";
import { cn } from "@agent-vali/ui";
import { useI18n, type Lang } from "../i18n";
import { href, type Route } from "../router";
import { GROUP_LABEL, MORE, MORE_ITEMS, NAV, TAB_KEYS, activeKey, navSections, type NavItem } from "../nav";

export const REPO_URL = "https://github.com/SergiuCiausu/agent-vali-public";

function LangToggle({ className }: { className?: string }) {
  const { lang, setLang, t } = useI18n();
  return (
    <div
      role="group"
      aria-label={t({ en: "Language", ro: "Limba" })}
      className={cn("flex rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] p-0.5", className)}
    >
      {(["en", "ro"] as Lang[]).map((l) => (
        <button
          key={l}
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
          className={cn(
            "h-7 rounded-[var(--radius-sm)] px-2.5 font-mono text-xs uppercase transition-colors",
            lang === l ? "bg-[var(--color-ink-900)] text-white" : "text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)]",
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function Brand() {
  return (
    <a href={href.dashboard} className="flex min-w-0 items-center gap-2">
      <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-md)] bg-[var(--color-brand-500)] font-mono text-sm font-semibold text-white">
        AV
      </span>
      <span className="truncate text-[15px] font-semibold tracking-tight">Agent Vali</span>
    </a>
  );
}

function SidebarLink({ item, active }: { item: NavItem; active: boolean }) {
  const { t } = useI18n();
  const Icon = item.icon;
  return (
    <a
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-10 items-center gap-3 rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors",
        active
          ? "bg-[var(--color-brand-50)] text-[var(--color-brand-700)]"
          : "text-[var(--color-ink-700)] hover:bg-[var(--color-ink-100)] hover:text-[var(--color-ink-900)]",
      )}
    >
      <Icon size={18} aria-hidden className="shrink-0" />
      <span className="truncate">{t(item.label)}</span>
    </a>
  );
}

function TabLink({ item, active }: { item: NavItem; active: boolean }) {
  const { t } = useI18n();
  const Icon = item.icon;
  return (
    <a
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
        active ? "text-[var(--color-brand-700)]" : "text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)]",
      )}
    >
      <Icon size={20} aria-hidden className="shrink-0" />
      <span className="max-w-full truncate">{t(item.label)}</span>
    </a>
  );
}

/** A thin strip in place of the real app's read-only banner: says the data is made up. */
function DemoBanner() {
  const { t } = useI18n();
  return (
    <p role="note" className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[var(--radius-md)] bg-[var(--color-warn-tint)] px-4 py-2.5 text-sm text-[var(--color-ink-900)]">
      <span className="font-medium">{t({ en: "Demo with made-up data.", ro: "Demo cu date inventate." })}</span>
      <span className="text-[var(--color-ink-700)]">
        {t({
          en: "Every company, person and figure is invented; the scoring, quote ranking, offer math and voice rules are the real code.",
          ro: "Firmele, persoanele și cifrele sunt inventate; scorul, clasamentul ofertelor, calculul ofertei și regulile vocale sunt codul real.",
        })}
      </span>
      <a href={REPO_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-[var(--color-brand-700)] underline underline-offset-2">
        <Code2 className="size-3.5" aria-hidden /> {t({ en: "Source", ro: "Cod sursă" })}
      </a>
    </p>
  );
}

/**
 * The real app's shell (apps/web components/shell/app-shell.tsx): sidebar on desktop;
 * thin top header and a bottom tab bar on mobile. The user button's place in the
 * sidebar footer holds the language toggle.
 */
export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  const { t } = useI18n();
  const active = activeKey(route);
  const tabs = [...TAB_KEYS.map((k) => NAV.find((n) => n.key === k)!), MORE];
  const moreActive = active === "more" || MORE_ITEMS.some((m) => m.key === active) || !TAB_KEYS.includes(active);
  return (
    <div className="min-h-dvh md:flex">
      <aside className="sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-[var(--color-ink-200)] bg-[var(--color-surface)] md:flex md:w-60 lg:w-64">
        <div className="flex h-16 items-center px-4">
          <Brand />
        </div>
        <nav aria-label={t({ en: "Main navigation", ro: "Navigare principală" })} className="flex-1 overflow-y-auto px-3 py-2">
          {navSections([...NAV, ...MORE_ITEMS]).map(({ group, items }, i) => (
            <div key={group ?? `plain-${i}`} className={i > 0 ? "pt-3" : undefined}>
              {group ? (
                <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-ink-500)]">{t(GROUP_LABEL[group])}</p>
              ) : null}
              <div className="space-y-0.5">
                {items.map((item) => (
                  <SidebarLink key={item.key} item={item} active={active === item.key} />
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="flex items-center gap-3 border-t border-[var(--color-ink-200)] px-4 py-3">
          <span className="grid size-8 place-items-center rounded-full bg-[var(--color-ink-100)] text-xs font-semibold text-[var(--color-ink-700)]" aria-hidden>
            D
          </span>
          <span className="min-w-0 flex-1 truncate text-xs text-[var(--color-ink-500)]">{t({ en: "Demo user", ro: "Utilizator demo" })}</span>
          <LangToggle />
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--color-ink-200)] bg-[var(--color-surface)] px-4 md:hidden">
        <Brand />
        <LangToggle />
      </header>

      <main className="min-w-0 flex-1 px-4 pb-[calc(88px+env(safe-area-inset-bottom))] pt-6 md:px-8 md:pb-10 md:pt-8">
        <div className="mx-auto w-full max-w-6xl">
          <DemoBanner />
          {children}
        </div>
      </main>

      <nav
        aria-label={t({ en: "Navigation", ro: "Navigare" })}
        className="fixed inset-x-0 bottom-0 z-40 flex h-[calc(64px+env(safe-area-inset-bottom))] border-t border-[var(--color-ink-200)] bg-[var(--color-surface)] pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {tabs.map((item) => (
          <TabLink key={item.key} item={item} active={item.key === "more" ? moreActive : active === item.key} />
        ))}
      </nav>
    </div>
  );
}

export { LangToggle };
