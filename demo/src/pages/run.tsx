/**
 * Rulări: mirrors the real /runs page (SectionHeader, the Rulări / Trimiteri
 * switch, the "În lucru" box and the run list; the sends view has the held
 * sends and the send audit). The "În lucru" box holds a discovery run you can
 * start: it replays the real pipeline on the mock companies (preset matcher,
 * ICP scorer, daily credit cap) step by step, and lands in the list when done.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Coins, Play, RotateCcw, SkipForward } from "lucide-react";
import { cn } from "@agent-vali/ui";
import { roCount } from "@prospect/core/ro_format";
import { useI18n, type Bi, type Lang } from "../i18n";
import { href } from "../router";
import { duration, num } from "../format";
import { COMPANIES, RUNS, SCHEDULED_SENDS, SENDS, SPENT_TODAY, type DiscoveryRun } from "../data/mock";
import { BUDGETS, LEADS, matchesPreset, paidLookupBlocked, PRESETS, type Lead } from "../data/pipeline";
import { REASON } from "../labels";
import { ago, buttonClass, cardClass, cardHeaderClass, fmtDateTime, hintClass, PageHeader, Pill, selectClass, StepRail, type RailStatus, type Tone } from "../components/leads/kit";

// --- the discovery replay -----------------------------------------------------------

type StepKey = "mfp" | "anaf" | "icp" | "paid" | "contacts";
const STEPS: { key: StepKey; label: Bi; free: boolean; hint: Bi }[] = [
  { key: "mfp", label: { en: "Read MFP filings", ro: "Citește bilanțurile MFP" }, free: true, hint: { en: "48,210 rows, filtered by CAEN, size and turnover", ro: "48.210 rânduri, filtrate după CAEN, mărime și cifră" } },
  { key: "anaf", label: { en: "Check at ANAF", ro: "Verifică la ANAF" }, free: true, hint: { en: "Name, address, active and VAT status", ro: "Nume, adresă, stare activă și TVA" } },
  { key: "icp", label: { en: "Apply the ICP rules", ro: "Aplică regulile ICP" }, free: true, hint: { en: "Hard rejects, then the score", ro: "Respingeri fixe, apoi scorul" } },
  { key: "paid", label: { en: "Paid registry lookup", ro: "Căutare plătită listafirme" }, free: false, hint: { en: "Administrators and website, one credit each", ro: "Administratori și site, un credit fiecare" } },
  { key: "contacts", label: { en: "Find contacts", ro: "Găsește contacte" }, free: true, hint: { en: "Company site, job ads, email patterns", ro: "Site-ul firmei, anunțuri, tipare de email" } },
];

interface Decision {
  step: StepKey;
  lead: Lead;
  kind: "keep" | "drop" | "paid" | "skip" | "contacts";
  why: Bi;
  credits?: number;
}

function plan(candidates: Lead[], creditCap: number): Decision[] {
  const ev: Decision[] = [];
  for (const l of candidates) ev.push({ step: "mfp", lead: l, kind: "keep", why: { en: `CAEN ${l.caen}, ${l.employees} employees`, ro: `CAEN ${l.caen}, ${l.employees} angajați` } });
  const active = candidates.filter((l) => {
    const ok = !l.inactive;
    ev.push({ step: "anaf", lead: l, kind: ok ? "keep" : "drop", why: ok ? { en: `Active, ${l.city}`, ro: `Activă, ${l.city}` } : REASON["reject:anaf_inactive"]! });
    return ok;
  });
  const passed = active.filter((l) => {
    ev.push({
      step: "icp",
      lead: l,
      kind: l.score.rejected ? "drop" : "keep",
      why: l.score.rejected ? REASON[l.score.reasons[0] ?? ""] ?? { en: "Rejected", ro: "Respins" } : { en: `Score ${l.score.score}`, ro: `Scor ${l.score.score}` },
    });
    return !l.score.rejected;
  });
  // Pay last, and best first: the highest scores get the limited credits.
  let used = SPENT_TODAY.listafirme;
  const ranked = [...passed].sort((a, b) => b.score.score - a.score.score);
  const paid: Lead[] = [];
  for (const l of ranked) {
    if (l.score.tier === "nurture" || l.score.tier === "cold") {
      ev.push({ step: "paid", lead: l, kind: "skip", why: { en: `Score ${l.score.score} is too low to pay for`, ro: `Scorul ${l.score.score} e prea mic ca să plătim` } });
      continue;
    }
    const blocked = used >= creditCap ? paidLookupBlocked(used) ?? "cap" : null;
    if (blocked) {
      ev.push({ step: "paid", lead: l, kind: "skip", why: { en: `Daily cap of ${creditCap} credits reached`, ro: blocked === "cap" ? `Plafonul de ${creditCap} credite a fost atins` : blocked } });
      continue;
    }
    used++;
    paid.push(l);
    ev.push({ step: "paid", lead: l, kind: "paid", credits: 1, why: { en: `Passed every free filter, score ${l.score.score}`, ro: `A trecut toate filtrele gratuite, scor ${l.score.score}` } });
  }
  for (const l of paid) {
    const n = l.contacts.filter((c) => c.kind === "person").length;
    ev.push({
      step: "contacts",
      lead: l,
      kind: n ? "contacts" : "skip",
      why: n ? { en: `${n} ${n === 1 ? "person" : "people"} found`, ro: `${n} ${n === 1 ? "persoană găsită" : "persoane găsite"}` } : { en: "Only the company line", ro: "Doar numărul firmei" },
    });
  }
  return ev;
}

const KIND: Record<Decision["kind"], { tone: Tone; label: Bi }> = {
  keep: { tone: "info", label: { en: "kept", ro: "păstrat" } },
  contacts: { tone: "ok", label: { en: "contacts", ro: "contacte" } },
  paid: { tone: "warn", label: { en: "1 credit", ro: "1 credit" } },
  drop: { tone: "danger", label: { en: "dropped", ro: "eliminat" } },
  skip: { tone: "neutral", label: { en: "skipped", ro: "omis" } },
};

// --- run rows -----------------------------------------------------------------------

interface RunRow extends DiscoveryRun {
  minute: number;
  live?: boolean;
}

const runId = (r: RunRow) => {
  const d = ago(r.daysAgo, r.hour, r.minute);
  const p = (n: number) => String(n).padStart(2, "0");
  return `discover-mfp-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(r.hour)}${p(r.minute)}`;
};
/** Ledger writes a run leaves: one per kept lead, one per paid lookup, one per contact. */
const writes = (r: DiscoveryRun) => r.matched + r.paidCredits + r.contacts;
const countText = (n: number, one: Bi, many: Bi, lang: Lang) => (lang === "ro" ? roCount(n, one.ro, many.ro) : `${num(n, lang)} ${n === 1 ? one.en : many.en}`);

// --- page ---------------------------------------------------------------------------

export function RunPage() {
  const { t, lang } = useI18n();
  const [view, setView] = useState<"runs" | "sends">("runs");
  const [extra, setExtra] = useState<RunRow[]>([]);
  const runs: RunRow[] = [...extra, ...RUNS.map((r, i) => ({ ...r, minute: (i * 17 + 4) % 60 }))];

  return (
    <div className="max-w-[1200px]">
      <PageHeader
        title={t({ en: "Runs", ro: "Rulări" })}
        subtitle={view === "runs" ? countText(runs.length, { en: "run", ro: "rulare" }, { en: "runs", ro: "rulări" }, lang) : t({ en: "Who sent what, in which mode and to whom", ro: "Cine a trimis ce, în ce mod și către cine" })}
      />
      <nav aria-label={t({ en: "View", ro: "Vizualizare" })} className="mt-4 inline-flex gap-1 rounded-[var(--radius-md)] bg-[var(--color-canvas)] p-1">
        {(
          [
            ["runs", { en: "Runs", ro: "Rulări" }],
            ["sends", { en: "Sends", ro: "Trimiteri" }],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            onClick={() => setView(id)}
            className={cn(
              "cursor-pointer rounded-[var(--radius-sm)] px-3 py-1.5 text-[13px] transition-colors duration-150",
              view === id ? "bg-[var(--color-surface)] text-[var(--color-ink-900)] shadow-[var(--shadow-sm)]" : "text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)]",
            )}
          >
            {t(label)}
          </button>
        ))}
      </nav>

      {view === "runs" ? (
        <>
          <section aria-label={t({ en: "In progress", ro: "În lucru" })} className="mt-6 rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)]">
            <h2 className="border-b border-[var(--color-ink-200)] px-4 py-3 text-[13px] font-semibold text-[var(--color-ink-900)]">{t({ en: "In progress", ro: "În lucru" })}</h2>
            <DiscoveryRunner onDone={(r) => setExtra((xs) => [r, ...xs])} />
          </section>
          <RunList runs={runs} />
        </>
      ) : (
        <SendsView />
      )}
    </div>
  );
}

function DiscoveryRunner({ onDone }: { onDone: (r: RunRow) => void }) {
  const { t, lang } = useI18n();
  const [presetKey, setPresetKey] = useState("all_factories");
  const [cap, setCap] = useState(BUDGETS.listafirme_credits);
  const [shown, setShown] = useState(-1);
  const started = useRef<number>(0);
  const reported = useRef(false);

  const preset = PRESETS.find((p) => p.key === presetKey)!;
  const candidates = useMemo(() => LEADS.filter((l) => matchesPreset(l, preset)), [preset]);
  const events = useMemo(() => plan(candidates, cap), [candidates, cap]);
  const running = shown >= 0 && shown < events.length;
  const done = shown >= events.length && events.length > 0;

  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(() => setShown((s) => s + 1), events[shown]?.step === "mfp" ? 25 : 140);
    return () => window.clearTimeout(id);
  }, [running, shown, events]);

  const visible = events.slice(0, Math.max(0, shown));
  const credits = visible.reduce((n, e) => n + (e.credits ?? 0), 0);
  const count = (k: StepKey, kinds: Decision["kind"][]) => visible.filter((e) => e.step === k && kinds.includes(e.kind)).length;

  // A finished run joins the list below, like a real one.
  useEffect(() => {
    if (!done || reported.current) return;
    reported.current = true;
    const now = new Date();
    const paid = events.filter((e) => e.kind === "paid").length;
    onDone({
      id: `live-${now.getTime()}`,
      preset: presetKey,
      daysAgo: 0,
      hour: now.getHours(),
      minute: now.getMinutes(),
      scanned: 48_210,
      matched: events.filter((e) => e.step === "icp" && e.kind === "keep").length,
      anafCalls: events.filter((e) => e.step === "anaf").length,
      paidCredits: paid,
      contacts: events.filter((e) => e.kind === "contacts").reduce((n, e) => n + e.lead.contacts.filter((c) => c.kind === "person").length, 0),
      durationS: Math.max(1, Math.round((Date.now() - started.current) / 1000)),
      status: "done",
      live: true,
    });
  }, [done, events, onDone, presetKey]);

  const stepState = (k: StepKey): RailStatus => {
    if (shown < 0) return "locked";
    const idx = STEPS.findIndex((s) => s.key === k);
    const cur = events[shown]?.step;
    const curIdx = cur ? STEPS.findIndex((s) => s.key === cur) : STEPS.length;
    return idx < curIdx ? "done" : idx === curIdx ? "current" : "locked";
  };
  const start = () => {
    reported.current = false;
    started.current = Date.now();
    setShown(0);
  };
  const reset = () => {
    reported.current = false;
    setShown(-1);
  };

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3 px-4 py-3">
        <div className="min-w-0">
          <div className="text-[13.5px] font-semibold text-[var(--color-ink-900)]">{t({ en: "Discover leads", ro: "Descoperă leaduri" })}</div>
          <p className={hintClass}>
            {t({ en: "Free sources narrow the list first; paid credits go only to the best leads left.", ro: "Sursele gratuite strâng lista întâi; creditele plătite merg doar la cele mai bune leaduri rămase." })}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2 sm:ml-auto">
          <label className="grid gap-1 text-[12px] font-medium text-[var(--color-ink-700)]">
            {t({ en: "ICP template", ro: "Șablon ICP" })}
            <select className={selectClass} value={presetKey} disabled={running} onChange={(e) => { setPresetKey(e.target.value); reset(); }}>
              {PRESETS.map((p) => (
                <option key={p.key} value={p.key}>
                  {t(p.label)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-[12px] font-medium text-[var(--color-ink-700)]">
            {t({ en: "Daily credit cap", ro: "Plafon zilnic de credite" })}
            <select className={selectClass} value={cap} disabled={running} onChange={(e) => { setCap(Number(e.target.value)); reset(); }}>
              {[12, 15, 20].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          {!running && !done ? (
            <button type="button" className={buttonClass("primary", "md")} onClick={start}>
              <Play size={13} aria-hidden /> {t({ en: "Start", ro: "Pornește" })}
            </button>
          ) : running ? (
            <button type="button" className={buttonClass("secondary", "md")} onClick={() => setShown(events.length)}>
              <SkipForward size={13} aria-hidden /> {t({ en: "Skip to the end", ro: "Sari la final" })}
            </button>
          ) : (
            <button type="button" className={buttonClass("secondary", "md")} onClick={reset}>
              <RotateCcw size={13} aria-hidden /> {t({ en: "Start over", ro: "De la capăt" })}
            </button>
          )}
        </div>
      </div>

      <div className="border-t border-[var(--color-ink-100)] px-3 pt-4 pb-3">
        <StepRail
          className="grid"
          items={STEPS.map((s) => {
            const st = stepState(s.key);
            const kept = count(s.key, ["keep", "paid", "contacts"]);
            const dropped = count(s.key, ["drop", "skip"]);
            return {
              key: s.key,
              label: t(s.label),
              status: st,
              sub: (
                <>
                  <span className={cn("text-[11px]", s.free ? "text-[var(--color-ink-500)]" : "font-medium text-[var(--color-warn)]")}>
                    {s.free ? t({ en: "Free", ro: "Gratuit" }) : t({ en: "Credits", ro: "Credite" })}
                  </span>
                  {st !== "locked" ? (
                    <span className="text-[11px] text-[var(--color-ink-700)] tabular-nums">
                      {s.key === "mfp"
                        ? t({ en: `${kept} match`, ro: `${kept} potriviri` })
                        : t({ en: `${kept} kept · ${dropped} out`, ro: `${kept} păstrate · ${dropped} scoase` })}
                    </span>
                  ) : (
                    <span className="hidden text-[11px] text-[var(--color-ink-500)] lg:block">{t(s.hint)}</span>
                  )}
                </>
              ),
            };
          })}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-[var(--color-ink-100)] px-4 py-2.5 text-[12.5px]">
        <Coins size={14} aria-hidden className="text-[var(--color-warn)]" />
        <span className="font-medium text-[var(--color-ink-900)] tabular-nums">
          {t({ en: `${credits} credits this run`, ro: `${credits} credite în această rulare` })}
        </span>
        <span className="text-[var(--color-ink-500)] tabular-nums">
          {t({ en: `${SPENT_TODAY.listafirme + credits} of ${cap} used today`, ro: `${SPENT_TODAY.listafirme + credits} din ${cap} folosite azi` })}
        </span>
        {shown < 0 ? (
          <span className="text-[var(--color-ink-500)] sm:ml-auto">
            {t({ en: `${candidates.length} of ${COMPANIES.length} demo companies match “${preset.label.en}”.`, ro: `${candidates.length} din ${COMPANIES.length} firme demo se potrivesc cu „${preset.label.ro}”.` })}
          </span>
        ) : (
          <span className="text-[var(--color-ink-500)] tabular-nums sm:ml-auto">
            {visible.length}/{events.length}
          </span>
        )}
      </div>

      {shown >= 0 ? (
        <ol aria-live="polite" className="max-h-[26rem] divide-y divide-[var(--color-ink-100)] overflow-y-auto border-t border-[var(--color-ink-200)]">
          {visible
            .map((e, i) => ({ e, i }))
            .reverse()
            .filter(({ e }) => e.step !== "mfp")
            .map(({ e, i }) => (
              <li key={i} className="animate-fade-up grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 px-4 py-2.5 md:grid-cols-[auto_auto_minmax(0,1fr)]">
                <Pill tone={KIND[e.kind].tone}>{t(KIND[e.kind].label)}</Pill>
                <div className="hidden font-mono text-[12px] text-[var(--color-ink-500)] md:block">lead/{e.step}</div>
                <div className="min-w-0">
                  <a href={href.lead(e.lead.id)} className="block truncate text-[13px] font-medium text-[var(--color-ink-900)] hover:text-[var(--color-brand-700)] hover:underline">
                    {e.lead.name}
                  </a>
                  <div className="mt-0.5 text-[11.5px] text-[var(--color-ink-500)]">{t(e.why)}</div>
                </div>
              </li>
            ))}
        </ol>
      ) : null}
      {done ? (
        <p className="border-t border-[var(--color-ink-200)] px-4 py-2.5 text-[12.5px] text-[var(--color-ink-700)]">
          <Pill tone="ok">{t({ en: "Succeeded", ro: "Reușită" })}</Pill>{" "}
          {t({ en: "The run is now first in the list below.", ro: "Rularea apare acum prima în lista de mai jos." })}
        </p>
      ) : null}
    </div>
  );
}

function RunList({ runs }: { runs: RunRow[] }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className={cn("mt-6 divide-y divide-[var(--color-ink-200)] overflow-hidden", cardClass)}>
      {runs.map((r) => {
        const id = runId(r);
        const isOpen = open === r.id;
        const p = PRESETS.find((x) => x.key === r.preset);
        return (
          <li key={r.id}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : r.id)}
              className={cn("grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-3 text-left transition-colors duration-150 hover:bg-[var(--color-canvas)] md:grid-cols-[minmax(0,1fr)_auto_auto_auto]", r.live && "bg-[var(--color-brand-50)]")}
            >
              <div className="truncate font-mono text-[12.5px] text-[var(--color-ink-900)]">{id}</div>
              <div className="hidden text-[11px] text-[var(--color-ink-500)] tabular-nums md:block">{countText(writes(r), { en: "write", ro: "scriere" }, { en: "writes", ro: "scrieri" }, lang)}</div>
              <div className="font-mono text-[11px] text-[var(--color-ink-500)]">{fmtDateTime(ago(r.daysAgo, r.hour, r.minute), lang)}</div>
              <ChevronDown aria-hidden className={cn("hidden size-4 text-[var(--color-ink-500)] transition-transform duration-150 md:block", isOpen && "rotate-180")} />
            </button>
            {isOpen ? (
              <div className="border-t border-[var(--color-ink-100)] bg-[var(--color-ink-50)] px-5 py-4">
                <div className="flex flex-wrap items-center gap-2 text-[13px]">
                  <Pill tone={r.status === "done" ? "ok" : "warn"}>{r.status === "done" ? t({ en: "Succeeded", ro: "Reușită" }) : t({ en: "Stopped at the credit cap", ro: "Oprită la plafonul de credite" })}</Pill>
                  <span className="font-medium text-[var(--color-ink-900)]">{t({ en: "Discover leads", ro: "Descoperă leaduri" })}</span>
                  <span className="text-[var(--color-ink-500)]">· {p ? t(p.label) : r.preset}</span>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    [t({ en: "MFP rows read", ro: "Rânduri MFP citite" }), num(r.scanned, lang)],
                    [t({ en: "ANAF checks", ro: "Verificări ANAF" }), num(r.anafCalls, lang)],
                    [t({ en: "Kept", ro: "Păstrate" }), num(r.matched, lang)],
                    [t({ en: "Credits", ro: "Credite" }), num(r.paidCredits, lang)],
                    [t({ en: "Contacts", ro: "Contacte" }), num(r.contacts, lang)],
                    [t({ en: "Duration", ro: "Durată" }), duration(r.durationS, lang)],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-[11.5px] text-[var(--color-ink-500)]">{k}</dt>
                      <dd className="text-[15px] font-semibold text-[var(--color-ink-900)] tabular-nums">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

// --- sends --------------------------------------------------------------------------

const WHAT: Record<string, Bi> = {
  outreach: { en: "Message", ro: "Mesaj" },
  offer: { en: "Offers", ro: "Oferte" },
  reply: { en: "Reply", ro: "Răspuns" },
  meeting_invite: { en: "Audit invite", ro: "Invitație audit" },
};
const who = (actor: string) => `…${actor.slice(-6)}`;

function SendsView() {
  const { t, lang } = useI18n();
  const [gone, setGone] = useState<Set<string>>(new Set());
  const waiting = SCHEDULED_SENDS.filter((s) => !gone.has(s.id));
  const name = (id: string | null) => COMPANIES.find((c) => c.id === id)?.name ?? null;

  return (
    <div className="mt-6 grid gap-4">
      {waiting.length ? (
        <section className={cardClass}>
          <div className={cardHeaderClass}>
            <h2 className="text-[13.5px] font-semibold text-[var(--color-ink-900)]">{t({ en: "Waiting for the sending window", ro: "În așteptarea ferestrei de trimitere" })}</h2>
          </div>
          <ul className="divide-y divide-[var(--color-ink-200)]">
            {waiting.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0 text-[13px] text-[var(--color-ink-900)]">
                  {r.what === "offer" ? t({ en: "Offers", ro: "Oferte" }) : t({ en: "Messages", ro: "Mesaje" })} · {t({ en: "leaves", ro: "pleacă" })} {fmtDateTime(new Date(Date.now() + r.inHours * 3_600_000), lang)}
                  {r.companyId ? (
                    <>
                      {" · "}
                      <a className="hover:underline" href={href.lead(r.companyId)}>
                        {name(r.companyId)}
                      </a>
                    </>
                  ) : (
                    t({ en: " · all leads", ro: " · toate leadurile" })
                  )}
                  <span className="text-[var(--color-ink-500)]">
                    {" "}
                    · {t({ en: "confirmed by", ro: "confirmat de" })} {who(r.actor)}
                  </span>
                </div>
                <button type="button" className={buttonClass("ghost", "sm")} onClick={() => setGone((g) => new Set(g).add(r.id))}>
                  {t({ en: "Cancel", ro: "Anulează" })}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={cardClass}>
        <div className={cardHeaderClass}>
          <h2 className="text-[13.5px] font-semibold text-[var(--color-ink-900)]">{t({ en: "Sends", ro: "Trimiteri" })}</h2>
        </div>
        <ul className="divide-y divide-[var(--color-ink-200)]">
          {SENDS.map((s) => (
            <li key={s.id} className="grid gap-1 px-5 py-3 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-start md:gap-3">
              <div className="flex flex-wrap gap-1.5">
                <Pill tone={s.mode === "test" ? "info" : "ok"}>{s.mode === "test" ? "Test" : t({ en: "Live", ro: "Producție" })}</Pill>
              </div>
              <div className="min-w-0 text-[13px]">
                <div className="break-words text-[var(--color-ink-900)]">
                  {t(WHAT[s.what]!)} {t({ en: "to", ro: "către" })} <span className="font-mono text-[12.5px]">{s.to}</span>
                  {s.routedTo ? (
                    <>
                      {" → "}
                      <span className="font-mono text-[12.5px]">{s.routedTo}</span>
                    </>
                  ) : null}
                </div>
                <div className="mt-0.5 text-[12px] text-[var(--color-ink-500)]">
                  „{t(s.subject)}” · {t({ en: "confirmed by", ro: "confirmat de" })} {who(s.actor)}
                  {s.confirmText ? (
                    <>
                      {" · "}
                      {t({ en: "typed", ro: "a tastat" })} <span className="font-mono">{s.confirmText}</span>
                    </>
                  ) : null}
                  {" · "}
                  <a className="hover:underline" href={href.lead(s.companyId)}>
                    lead
                  </a>
                  {" · "}
                  <span className="font-mono">{s.runId}</span>
                </div>
              </div>
              <div className="font-mono text-[11px] text-[var(--color-ink-500)]">{fmtDateTime(ago(s.daysAgo, s.hour, 12), lang)}</div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
