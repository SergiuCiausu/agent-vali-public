import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowUp, Sparkles } from "lucide-react";
import { SectionHeader } from "@agent-vali/ui";
import { cn } from "@agent-vali/ui";
import { useI18n, type Bi } from "../i18n";
import { BoardCard, PeopleCard, QueueCard, SpendCard, WeekCard, WhyCard } from "../cards/cards";
import { LEADS } from "../data/pipeline";

interface Script {
  id: string;
  q: Bi;
  /** Lower-case words that pick this answer when typed. */
  words: string[];
  steps: Bi[];
  text: Bi;
  card: () => ReactNode;
}

const topHot = LEADS.find((l) => !l.score.rejected && l.score.tier === "hot" && l.contacts.some((c) => c.kind === "person")) ?? LEADS[0]!;

const SCRIPTS: Script[] = [
  {
    id: "week",
    q: { en: "Who should I contact this week?", ro: "Pe cine contactez săptămâna asta?" },
    words: ["week", "contact", "call", "săptămân", "sun", "contactez"],
    steps: [{ en: "Reading leads with contacts", ro: "Citesc leadurile cu contacte" }, { en: "Ordering by score", ro: "Ordonez după scor" }],
    text: { en: "These have a person to talk to and the best scores. Calls first, then the emails.", ro: "Acestea au o persoană de contact și cele mai bune scoruri. Întâi telefoanele, apoi emailurile." },
    card: () => <WeekCard />,
  },
  {
    id: "board",
    q: { en: "Show the pipeline by stage", ro: "Arată pipeline-ul pe etape" },
    words: ["pipeline", "stage", "board", "etap", "tabl"],
    steps: [{ en: "Grouping leads by stage", ro: "Grupez leadurile pe etape" }],
    text: { en: "Here is where every scored lead sits right now.", ro: "Iată unde se află acum fiecare lead punctat." },
    card: () => <BoardCard />,
  },
  {
    id: "people",
    q: { en: `Who did we find at ${topHot.name}?`, ro: `Pe cine am găsit la ${topHot.name}?` },
    words: ["who", "people", "find", "found", "persoan", "găsit", "gasit"],
    steps: [{ en: "Opening the lead", ro: "Deschid leadul" }, { en: "Reading its contacts", ro: "Citesc contactele" }],
    text: { en: "Found through the registry, the company site, job ads and email patterns. Sure is how certain the match is.", ro: "Găsite prin registru, site-ul firmei, anunțuri și tipare de email. Sigur arată cât de sigură e potrivirea." },
    card: () => <PeopleCard lead={topHot} />,
  },
  {
    id: "why",
    q: { en: `Why is ${topHot.name} a hot lead?`, ro: `De ce e ${topHot.name} lead fierbinte?` },
    words: ["why", "score", "hot", "de ce", "scor", "fierbinte"],
    steps: [{ en: "Scoring with the ICP rules", ro: "Calculez scorul cu regulile ICP" }],
    text: { en: "The biggest points come from these rules:", ro: "Cele mai multe puncte vin din aceste reguli:" },
    card: () => <WhyCard lead={topHot} />,
  },
  {
    id: "spend",
    q: { en: "How much did we spend today?", ro: "Cât am cheltuit azi?" },
    words: ["spend", "spent", "cost", "budget", "cheltuit", "cost", "buget"],
    steps: [{ en: "Adding up today's usage", ro: "Adun consumul de azi" }],
    text: { en: "All three are under their daily caps. The registry cap stops paid lookups by itself.", ro: "Toate trei sunt sub plafonul zilnic. Plafonul registrului oprește singur căutările plătite." },
    card: () => <SpendCard />,
  },
  {
    id: "queue",
    q: { en: "What's waiting to be sent?", ro: "Ce așteaptă să fie trimis?" },
    words: ["send", "sent", "queue", "waiting", "trimis", "coad", "așteapt"],
    steps: [{ en: "Checking the outreach queue", ro: "Verific coada de mesaje" }],
    text: { en: "Nothing goes out without a person approving it first.", ro: "Nimic nu pleacă fără să fie aprobat întâi de un om." },
    card: () => <QueueCard />,
  },
];

interface Msg {
  id: number;
  role: "user" | "assistant";
  text: Bi;
  script?: Script;
  pending?: boolean;
}

function pickScript(text: string): Script | null {
  const s = text.toLowerCase();
  return SCRIPTS.find((x) => x.words.some((w) => s.includes(w))) ?? null;
}

/** Decorative voice ring. The real app listens; the demo only shows the look. */
function VoiceRing({ busy }: { busy: boolean }) {
  return (
    <div className="relative grid size-16 shrink-0 place-items-center" aria-hidden>
      <svg viewBox="0 0 64 64" className={cn("absolute inset-0", busy && "animate-ring")}>
        <circle cx="32" cy="32" r="28" fill="none" stroke="var(--color-brand-200)" strokeWidth="2" />
        <circle cx="32" cy="32" r="22" fill="none" stroke="var(--color-brand-400)" strokeWidth="2" strokeDasharray="4 6" />
      </svg>
      <span className="grid size-9 place-items-center rounded-full bg-[var(--color-brand-500)] text-white">
        <Sparkles className="size-4" />
      </span>
    </div>
  );
}

export function Assistant() {
  const { t } = useI18n();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const nextId = useRef(1);
  const end = useRef<HTMLDivElement>(null);
  const busy = msgs.some((m) => m.pending);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [msgs]);

  const ask = (q: Bi, script: Script | null) => {
    if (busy) return;
    const uid = nextId.current++;
    const aid = nextId.current++;
    setMsgs((m) => [
      ...m,
      { id: uid, role: "user", text: q },
      script
        ? { id: aid, role: "assistant", text: script.text, script, pending: true }
        : {
            id: aid,
            role: "assistant",
            pending: true,
            text: {
              en: "This demo answers a fixed set of questions. Try one of the suggestions below.",
              ro: "Demo-ul răspunde la un set fix de întrebări. Încercați una dintre sugestiile de mai jos.",
            },
          },
    ]);
    window.setTimeout(() => setMsgs((m) => m.map((x) => (x.id === aid ? { ...x, pending: false } : x))), 900);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    setInput("");
    ask({ en: text, ro: text }, pickScript(text));
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <SectionHeader
        eyebrow={t({ en: "Assistant", ro: "Asistent" })}
        title={t({ en: "Ask about your leads", ro: "Întrebați despre leaduri" })}
        meta={t({
          en: "Scripted answers on the demo data. In the real app the model calls the same pipeline through tools and every change needs a confirmation.",
          ro: "Răspunsuri scrise dinainte, pe datele demo. În aplicația reală modelul folosește același pipeline prin unelte, iar orice modificare cere confirmare.",
        })}
      />

      <div className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] shadow-[var(--shadow-sm)]">
        <div className="min-h-[22rem] space-y-4 p-4" aria-live="polite">
          {msgs.length === 0 && (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <VoiceRing busy={false} />
              <p className="max-w-sm text-sm text-[var(--color-ink-500)]">
                {t({ en: "Pick a question to see how answers come back as cards.", ro: "Alegeți o întrebare ca să vedeți cum vin răspunsurile sub formă de carduri." })}
              </p>
            </div>
          )}
          {msgs.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="animate-fade-up flex justify-end">
                <p className="max-w-[85%] rounded-[var(--radius-md)] rounded-br-[4px] bg-[var(--color-ink-900)] px-3 py-2 text-sm text-white">{t(m.text)}</p>
              </div>
            ) : (
              <div key={m.id} className="animate-fade-up flex gap-3">
                <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-[var(--color-brand-500)] text-white" aria-hidden>
                  <Sparkles className="size-3.5" />
                </span>
                <div className="min-w-0 flex-1 space-y-2">
                  {m.script && (
                    <ul className="space-y-0.5 text-xs text-[var(--color-ink-500)]">
                      {m.script.steps.map((s) => (
                        <li key={s.en} className="flex items-center gap-1.5">
                          <span className={cn("size-1.5 rounded-full", m.pending ? "animate-pulse bg-[var(--color-brand-400)]" : "bg-[var(--color-ok)]")} />
                          {t(s)}
                        </li>
                      ))}
                    </ul>
                  )}
                  {m.pending ? (
                    <p className="text-sm text-[var(--color-ink-400)]">{t({ en: "Working…", ro: "Lucrez…" })}</p>
                  ) : (
                    <>
                      <p className="text-sm text-[var(--color-ink-900)]">{t(m.text)}</p>
                      {m.script?.card()}
                    </>
                  )}
                </div>
              </div>
            ),
          )}
          <div ref={end} />
        </div>

        <div className="border-t border-[var(--color-ink-100)] p-3">
          <div className="mb-3 flex flex-wrap gap-2">
            {SCRIPTS.map((s) => (
              <button
                key={s.id}
                disabled={busy}
                onClick={() => ask(s.q, s)}
                className="rounded-[var(--radius-pill)] border border-[var(--color-ink-200)] px-3 py-1 text-xs text-[var(--color-ink-700)] transition-colors hover:border-[var(--color-brand-300)] hover:bg-[var(--color-brand-50)] disabled:opacity-50"
              >
                {t(s.q)}
              </button>
            ))}
          </div>
          <form onSubmit={submit} className="flex gap-2">
            <label htmlFor="ask" className="sr-only">
              {t({ en: "Your question", ro: "Întrebarea dvs." })}
            </label>
            <input
              id="ask"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t({ en: "Ask about leads, contacts or spend…", ro: "Întrebați despre leaduri, contacte sau costuri…" })}
              className="h-10 min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--color-ink-200)] px-3 text-sm"
              autoComplete="off"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label={t({ en: "Send", ro: "Trimite" })}
              className="grid size-10 place-items-center rounded-[var(--radius-md)] bg-[var(--color-brand-500)] text-white hover:bg-[var(--color-brand-600)] disabled:opacity-40"
            >
              <ArrowUp className="size-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
