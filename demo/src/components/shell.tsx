import type { ReactNode } from "react";
import { Bot, Code2, FileText, LayoutDashboard, Mic, Play, Scale, ShieldAlert, Truck, Users } from "lucide-react";
import { cn } from "@agent-vali/ui";
import { useI18n, type Lang } from "../i18n";
import { href, type Route } from "../router";

export const REPO_URL = "https://github.com/SergiuCiausu/agent-vali-public";

function LangToggle() {
  const { lang, setLang, t } = useI18n();
  return (
    <div role="group" aria-label={t({ en: "Language", ro: "Limba" })} className="flex rounded-[var(--radius-sm)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] p-0.5">
      {(["en", "ro"] as Lang[]).map((l) => (
        <button
          key={l}
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
          className={cn(
            "h-7 rounded-[4px] px-2.5 font-mono text-xs uppercase transition-colors",
            lang === l ? "bg-[var(--color-ink-900)] text-white" : "text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)]",
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  const { t } = useI18n();
  const nav = [
    { key: "dashboard", href: href.dashboard, icon: LayoutDashboard, label: t({ en: "Dashboard", ro: "Panou" }) },
    { key: "leads", href: href.leads, icon: Users, label: t({ en: "Leads", ro: "Leaduri" }) },
    { key: "run", href: href.run, icon: Play, label: t({ en: "Run discovery", ro: "Rulează descoperirea" }) },
    { key: "assistant", href: href.assistant, icon: Bot, label: t({ en: "Assistant", ro: "Asistent" }) },
    { key: "quotes", href: href.quotes, icon: Scale, label: t({ en: "Quotes", ro: "Oferte furnizori" }) },
    { key: "offer", href: href.offer, icon: FileText, label: t({ en: "Offer", ro: "Ofertă" }) },
    { key: "orders", href: href.orders, icon: Truck, label: t({ en: "Orders", ro: "Comenzi" }) },
    { key: "voice", href: href.voice, icon: Mic, label: t({ en: "Voice", ro: "Voce" }) },
    { key: "monitor", href: href.monitor, icon: ShieldAlert, label: t({ en: "AI monitor", ro: "Monitor AI" }) },
  ];
  const active = route.page === "lead" ? "leads" : route.page;
  return (
    <div className="min-h-dvh">
      <div className="bg-[var(--color-ink-900)] px-4 py-2 text-center text-xs text-[var(--color-ink-100)]">
        <span className="font-medium text-white">{t({ en: "Demo with made-up data", ro: "Demo cu date inventate" })}</span>
        <span className="mx-2 text-[var(--color-ink-400)]">·</span>
        {t({
          en: "Every company, person and figure here is invented. The scoring, filters, quote ranking, offer math and voice rules are the real code.",
          ro: "Toate firmele, persoanele și cifrele sunt inventate. Scorul, filtrele, clasamentul ofertelor, calculul ofertei și regulile vocale sunt codul real.",
        })}
        <a href={REPO_URL} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 underline underline-offset-2 hover:text-white">
          <Code2 className="size-3" aria-hidden /> {t({ en: "Source", ro: "Cod sursă" })}
        </a>
      </div>
      <header className="sticky top-0 z-20 border-b border-[var(--color-ink-200)] bg-[var(--color-canvas)]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 sm:px-6">
          <a href={href.dashboard} className="flex items-center gap-2 font-semibold tracking-tight text-[var(--color-ink-900)]">
            <span className="grid size-7 place-items-center rounded-[var(--radius-sm)] bg-[var(--color-brand-500)] text-sm text-white" aria-hidden>
              V
            </span>
            Agent Vali
          </a>
          <nav aria-label={t({ en: "Main", ro: "Principal" })} className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto px-1 sm:order-none sm:w-auto sm:flex-1">
            {nav.map((n) => (
              <a
                key={n.key}
                href={n.href}
                aria-current={active === n.key ? "page" : undefined}
                className={cn(
                  "flex h-9 shrink-0 items-center gap-2 rounded-[var(--radius-sm)] px-3 text-sm transition-colors",
                  active === n.key
                    ? "bg-[var(--color-surface)] font-medium text-[var(--color-ink-900)] shadow-[var(--shadow-sm)]"
                    : "text-[var(--color-ink-500)] hover:bg-[var(--color-ink-100)] hover:text-[var(--color-ink-900)]",
                )}
              >
                <n.icon className="size-4" aria-hidden />
                {n.label}
              </a>
            ))}
          </nav>
          <div className="ml-auto sm:ml-0">
            <LangToggle />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      <footer className="mx-auto max-w-6xl px-4 pb-10 text-xs text-[var(--color-ink-500)] sm:px-6">
        {t({
          en: "Agent Vali: lead discovery for Romanian manufacturers. Sources in the real app: MFP open data, ANAF, a paid company registry, web search and public job and procurement data.",
          ro: "Agent Vali: descoperire de leaduri pentru producători din România. Surse în aplicația reală: date deschise MFP, ANAF, un registru plătit, căutare web și date publice despre angajări și achiziții.",
        })}
      </footer>
    </div>
  );
}
