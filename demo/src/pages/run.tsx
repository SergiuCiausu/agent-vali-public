import { useEffect, useMemo, useRef, useState } from "react";
import { CircleCheck, CircleDashed, Coins, LoaderCircle, Play, RotateCcw, SkipForward } from "lucide-react";
import { Button, SectionHeader, StatusPill } from "@agent-vali/ui";
import { cn } from "@agent-vali/ui";
import { useI18n, type Bi } from "../i18n";
import { href } from "../router";
import { num } from "../format";
import { Field, Panel, selectClass } from "../components/ui";
import { SPENT_TODAY } from "../data/mock";
import { BUDGETS, LEADS, matchesPreset, paidLookupBlocked, PRESETS, type Lead } from "../data/pipeline";
import { REASON } from "../labels";

type StepKey = "mfp" | "anaf" | "icp" | "paid" | "contacts";
const STEPS: { key: StepKey; label: Bi; free: boolean; hint: Bi }[] = [
  { key: "mfp", label: { en: "Read MFP filings", ro: "Citește bilanțurile MFP" }, free: true, hint: { en: "48,210 rows, filtered by CAEN, size and turnover", ro: "48.210 rânduri, filtrate după CAEN, mărime și cifră" } },
  { key: "anaf", label: { en: "Check identity at ANAF", ro: "Verifică identitatea la ANAF" }, free: true, hint: { en: "Name, address, county, active and VAT status", ro: "Nume, adresă, județ, stare activă și TVA" } },
  { key: "icp", label: { en: "Apply the ICP rules", ro: "Aplică regulile ICP" }, free: true, hint: { en: "Hard rejects, then the score", ro: "Respingeri fixe, apoi scorul" } },
  { key: "paid", label: { en: "Paid registry lookup", ro: "Căutare plătită în registru" }, free: false, hint: { en: "Administrators and website, one credit each", ro: "Administratori și site, un credit fiecare" } },
  { key: "contacts", label: { en: "Find contacts", ro: "Găsește contacte" }, free: true, hint: { en: "Company site, job ads, email patterns", ro: "Site-ul firmei, anunțuri, tipare de email" } },
];

interface Event {
  step: StepKey;
  lead: Lead;
  kind: "keep" | "drop" | "paid" | "skip" | "contacts";
  why: Bi;
  credits?: number;
}

function plan(candidates: Lead[], creditCap: number): Event[] {
  const ev: Event[] = [];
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
    ev.push({ step: "contacts", lead: l, kind: n ? "contacts" : "skip", why: n ? { en: `${n} ${n === 1 ? "person" : "people"} found`, ro: `${n} ${n === 1 ? "persoană găsită" : "persoane găsite"}` } : { en: "Only the company line", ro: "Doar numărul firmei" } });
  }
  return ev;
}

export function RunPage() {
  const { t, lang } = useI18n();
  const [presetKey, setPresetKey] = useState("all_factories");
  const [cap, setCap] = useState(BUDGETS.listafirme_credits);
  const [shown, setShown] = useState(-1);
  const timer = useRef<number | null>(null);

  const preset = PRESETS.find((p) => p.key === presetKey)!;
  const candidates = useMemo(() => LEADS.filter((l) => matchesPreset(l, preset)), [preset]);
  const events = useMemo(() => plan(candidates, cap), [candidates, cap]);
  const running = shown >= 0 && shown < events.length;
  const done = shown >= events.length && events.length > 0;

  useEffect(() => {
    if (!running) return;
    timer.current = window.setTimeout(() => setShown((s) => s + 1), events[shown]?.step === "mfp" ? 25 : 150);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [running, shown, events]);

  const visible = events.slice(0, Math.max(0, shown));
  const credits = visible.reduce((n, e) => n + (e.credits ?? 0), 0);
  const stepState = (k: StepKey): "pending" | "running" | "done" => {
    if (shown < 0) return "pending";
    const idx = STEPS.findIndex((s) => s.key === k);
    const cur = events[shown]?.step;
    const curIdx = cur ? STEPS.findIndex((s) => s.key === cur) : STEPS.length;
    return idx < curIdx ? "done" : idx === curIdx ? "running" : "pending";
  };
  const count = (k: StepKey, kinds: Event["kind"][]) => visible.filter((e) => e.step === k && kinds.includes(e.kind)).length;

  const start = () => setShown(0);
  const finish = () => setShown(events.length);
  const reset = () => setShown(-1);

  return (
    <div className="space-y-5">
      <SectionHeader
        eyebrow={t({ en: "Lead discovery", ro: "Descoperire leaduri" })}
        title={t({ en: "Run discovery", ro: "Rulează descoperirea" })}
        meta={t({
          en: "A replay of one run on the demo data. Free sources narrow the list first; paid credits go only to the best leads that are left.",
          ro: "Reluarea unei rulări pe datele demo. Sursele gratuite strâng lista întâi; creditele plătite merg doar la cele mai bune leaduri rămase.",
        })}
      />

      <Panel>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-56">
            <Field label={t({ en: "ICP filter", ro: "Filtru ICP" })}>
              <select className={selectClass} value={presetKey} onChange={(e) => { setPresetKey(e.target.value); reset(); }} disabled={running}>
                {PRESETS.map((p) => (
                  <option key={p.key} value={p.key}>
                    {t(p.label)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="w-full sm:w-44">
            <Field label={t({ en: "Daily credit cap", ro: "Plafon zilnic de credite" })}>
              <select className={selectClass} value={cap} onChange={(e) => { setCap(Number(e.target.value)); reset(); }} disabled={running}>
                {[12, 15, 20].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="flex gap-2">
            {!running && !done && (
              <Button size="sm" onClick={start}>
                <Play className="mr-1.5 size-4" aria-hidden /> {t({ en: "Start run", ro: "Pornește" })}
              </Button>
            )}
            {running && (
              <Button size="sm" variant="secondary" onClick={finish}>
                <SkipForward className="mr-1.5 size-4" aria-hidden /> {t({ en: "Skip to the end", ro: "Sari la final" })}
              </Button>
            )}
            {done && (
              <Button size="sm" variant="secondary" onClick={reset}>
                <RotateCcw className="mr-1.5 size-4" aria-hidden /> {t({ en: "Reset", ro: "De la capăt" })}
              </Button>
            )}
          </div>
          <p className="text-xs text-[var(--color-ink-500)] sm:ml-auto">
            {t({ en: `${SPENT_TODAY.listafirme} credits already used today`, ro: `${SPENT_TODAY.listafirme} credite deja folosite azi` })}
          </p>
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-5">
        <Panel title={t({ en: "Steps", ro: "Pași" })} className="lg:col-span-2">
          <ol className="space-y-4" aria-live="polite">
            {STEPS.map((s) => {
              const st = stepState(s.key);
              const Icon = st === "done" ? CircleCheck : st === "running" ? LoaderCircle : CircleDashed;
              const kept = count(s.key, ["keep", "paid", "contacts"]);
              const dropped = count(s.key, ["drop", "skip"]);
              return (
                <li key={s.key} className="flex gap-3">
                  <Icon className={cn("mt-0.5 size-5 shrink-0", st === "done" ? "text-[var(--color-ok)]" : st === "running" ? "animate-spin text-[var(--color-brand-500)]" : "text-[var(--color-ink-300)]")} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("text-sm font-medium", st === "pending" && "text-[var(--color-ink-500)]")}>{t(s.label)}</span>
                      <span className={s.free ? "text-xs text-[var(--color-ok)]" : "text-xs font-medium text-[var(--color-brand-700)]"}>{s.free ? t({ en: "free", ro: "gratuit" }) : t({ en: "paid", ro: "plătit" })}</span>
                    </div>
                    <div className="text-xs text-[var(--color-ink-500)]">{t(s.hint)}</div>
                    {st !== "pending" && (
                      <div className="tabular mt-1 text-xs text-[var(--color-ink-700)]">
                        {s.key === "mfp"
                          ? t({ en: `${num(kept, lang)} match the filter`, ro: `${num(kept, lang)} se potrivesc` })
                          : t({ en: `${kept} kept · ${dropped} dropped`, ro: `${kept} păstrate · ${dropped} eliminate` })}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="mt-5 flex items-center gap-3 rounded-[var(--radius-md)] bg-[var(--color-ink-50)] px-3 py-2.5">
            <Coins className="size-5 text-[var(--color-brand-500)]" aria-hidden />
            <div className="text-sm">
              <div className="tabular font-semibold">
                {credits} {t({ en: "credits this run", ro: "credite în această rulare" })}
              </div>
              <div className="text-xs text-[var(--color-ink-500)]">
                {t({ en: `${SPENT_TODAY.listafirme + credits} of ${cap} used today`, ro: `${SPENT_TODAY.listafirme + credits} din ${cap} folosite azi` })}
              </div>
            </div>
          </div>
        </Panel>

        <Panel title={t({ en: "Decisions", ro: "Decizii" })} meta={shown < 0 ? t({ en: "start the run to watch", ro: "porniți rularea" }) : `${visible.length}/${events.length}`} className="lg:col-span-3" bodyClassName="p-0">
          {shown < 0 ? (
            <p className="p-4 text-sm text-[var(--color-ink-500)]">
              {t({ en: `${candidates.length} demo companies match “${preset.label.en}”.`, ro: `${candidates.length} firme demo se potrivesc cu „${preset.label.ro}”.` })}
            </p>
          ) : (
            <ol className="max-h-[32rem] divide-y divide-[var(--color-ink-100)] overflow-y-auto">
              {visible.map((e, i) => ({ e, i })).reverse().filter(({ e }) => e.step !== "mfp").map(({ e, i }) => (
                <li key={i} className="animate-fade-up flex items-start gap-3 px-4 py-2.5 text-sm">
                  <span className="w-16 shrink-0 pt-0.5 font-mono text-[11px] text-[var(--color-ink-400)] uppercase">{e.step}</span>
                  <div className="min-w-0 flex-1">
                    <a href={href.lead(e.lead.id)} className="block truncate font-medium hover:underline">
                      {e.lead.name}
                    </a>
                    <div className="text-xs text-[var(--color-ink-500)]">{t(e.why)}</div>
                  </div>
                  <StatusPill tone={e.kind === "paid" ? "warn" : e.kind === "drop" ? "danger" : e.kind === "skip" ? "neutral" : "ok"}>
                    {e.kind === "paid"
                      ? t({ en: "1 credit", ro: "1 credit" })
                      : e.kind === "drop"
                        ? t({ en: "Dropped", ro: "Eliminată" })
                        : e.kind === "skip"
                          ? t({ en: "Skipped", ro: "Sărită" })
                          : t({ en: "Kept", ro: "Păstrată" })}
                  </StatusPill>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </div>
  );
}
