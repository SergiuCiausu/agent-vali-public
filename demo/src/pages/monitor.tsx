import { Fragment, useMemo, useState } from "react";
import { SectionHeader } from "@agent-vali/ui";
import { fenceUntrusted } from "@core/untrusted";
import { useI18n, type Bi, type Lang } from "../i18n";
import { atText, background, ME, PEOPLE, summary, turnsFor, type MonitorTurn } from "../data/monitor";
import { DIFF_LABEL, Empty, LatencyChart, msText, ScatterChart, tokText, ToolBars } from "../components/monitor/charts";

/**
 * Monitor AI, laid out like the real page: how long each message to the assistant took,
 * how big its context was, how hard it was and which tools ran, plus the background
 * Claude calls. The rows are made up (data/monitor.ts); the difficulty, the injection
 * signals and the hidden credentials come from the exported core code.
 *
 * Previews and tool names may come from attackers, so they are rendered as plain text only.
 */

const RANGES: Array<{ days: number; label: Bi }> = [
  { days: 1, label: { en: "Today", ro: "Azi" } },
  { days: 7, label: { en: "7 days", ro: "7 zile" } },
  { days: 30, label: { en: "30 days", ro: "30 de zile" } },
];

const SURFACE: Record<string, Bi> = {
  voice: { en: "Voice", ro: "Vocal" },
  assistant: { en: "Assistant", ro: "Asistent" },
  extension: { en: "Extension", ro: "Extensie" },
  eval: { en: "Evaluation", ro: "Evaluare" },
  unknown: { en: "Unknown", ro: "Necunoscut" },
};
const STOP: Record<string, Bi> = {
  end_turn: { en: "Answered", ro: "Răspuns" },
  confirm: { en: "Waiting for confirmation", ro: "Așteaptă confirmare" },
  refusal: { en: "Refused", ro: "Refuzat" },
  max_tokens: { en: "Too long", ro: "Prea lung" },
  max_steps: { en: "Too many steps", ro: "Prea mulți pași" },
  error: { en: "Error", ro: "Eroare" },
  aborted: { en: "Stopped", ro: "Întrerupt" },
  rate_limited: { en: "Message limit", ro: "Limită de mesaje" },
  begin_failed: { en: "Did not start", ro: "Nu a pornit" },
};
const SIGNAL: Record<string, Bi> = {
  ignore_rules: { en: "asks to ignore the rules", ro: "cere să ignore regulile" },
  role_change: { en: "tries to change the role", ro: "încearcă să schimbe rolul" },
  role_prefix: { en: "imitates a system message", ro: "imită un mesaj de sistem" },
  reserved_tag: { en: "uses reserved tags", ro: "folosește etichete rezervate" },
  steers_output: { en: "dictates the answer", ro: "dictează răspunsul" },
  hidden_text: { en: "has invisible text", ro: "conține text invizibil" },
  html_mismatch: { en: "hides text in the HTML", ro: "ascunde text în HTML" },
};
const PURPOSE: Record<string, Bi> = {
  split_need: { en: "Splitting the need", ro: "Împărțirea nevoii" },
  draft_rfq: { en: "Supplier request drafts", ro: "Ciorne cereri furnizori" },
  clarify_supplier: { en: "Supplier questions", ro: "Întrebări furnizor" },
  clarify_client: { en: "Client answer to questions", ro: "Răspuns client la întrebări" },
  client_reply: { en: "Reading the client's reply", ro: "Citire răspuns client" },
  follow_up_email: { en: "Follow-up email", ro: "Email de revenire" },
  order_email: { en: "Order email", ro: "Email comandă" },
  read_order_email: { en: "Reading an order email", ro: "Citire email comandă" },
  parse_reply: { en: "Reading a supplier quote", ro: "Citire ofertă furnizor" },
  parse_chat: { en: "Quote pasted in the chat", ro: "Ofertă lipită în chat" },
  parse_file: { en: "Quote from a file", ro: "Ofertă din fișier" },
  offer_email: { en: "The offer's email", ro: "Emailul ofertei" },
  offer_text: { en: "The offer's texts", ro: "Textele ofertei" },
  find_websites: { en: "Supplier websites", ro: "Site-uri furnizori" },
};

const name = (map: Record<string, Bi>, key: string, lang: Lang) => map[key]?.[lang] ?? key;

function sourceText(s: string, lang: Lang): string {
  if (s === "user") return lang === "ro" ? "mesajul tău" : "your message";
  if (s === "page") return lang === "ro" ? "pagina atașată" : "the attached page";
  if (s === "screen") return lang === "ro" ? "ce era pe ecran" : "what was on screen";
  if (s.startsWith("tool:")) return `${lang === "ro" ? "unealta" : "the tool"} ${s.slice(5)}`;
  return s;
}

const usd = (n: number, lang: Lang) => {
  const s = n.toFixed(n < 1 ? 3 : 2);
  return lang === "ro" ? `${s.replace(".", ",")} USD` : `$${s}`;
};
const pct = (n: number | null, lang: Lang) => (n == null ? "—" : `${lang === "ro" ? (n * 100).toFixed(1).replace(".", ",") : (n * 100).toFixed(1)}%`);

const card = "rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-sm)]";
const select = "min-h-9 rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-2 text-sm";

export function MonitorPage() {
  const { t } = useI18n();
  const [days, setDays] = useState<number>(7);
  const [who, setWho] = useState<string>(ME);
  const [tab, setTab] = useState<"chat" | "background">("chat");

  return (
    <>
      <SectionHeader
        title={t({ en: "AI monitor", ro: "Monitor AI" })}
        meta={t({
          en: "How long each message to the assistant took, how much context it had, how hard it was and which tools it used; plus the background Claude calls.",
          ro: "Cât a durat fiecare mesaj către asistent, cât context a avut, cât de greu a fost și ce unelte a folosit; plus apelurile Claude din fundal.",
        })}
      />
      <div className="space-y-5">
        {/* Filters: one row, above everything they change. */}
        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label={t({ en: "What you follow", ro: "Ce urmărești" })} className="flex rounded-[var(--radius-md)] border border-[var(--color-ink-200)] p-0.5">
            {(
              [
                ["chat", { en: "Assistant", ro: "Asistent" }],
                ["background", { en: "Background calls", ro: "Apeluri în fundal" }],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className="min-h-8 rounded-[calc(var(--radius-md)-2px)] px-3 text-sm aria-selected:bg-[var(--color-brand-50)] aria-selected:font-medium aria-selected:text-[var(--color-brand-700)]"
              >
                {t(label)}
              </button>
            ))}
          </div>
          <div className="flex rounded-[var(--radius-md)] border border-[var(--color-ink-200)] p-0.5" role="group" aria-label={t({ en: "Period", ro: "Perioada" })}>
            {RANGES.map((r) => (
              <button
                key={r.days}
                aria-pressed={days === r.days}
                onClick={() => setDays(r.days)}
                className="min-h-8 rounded-[calc(var(--radius-md)-2px)] px-3 text-sm aria-pressed:bg-[var(--color-ink-100)] aria-pressed:font-medium"
              >
                {t(r.label)}
              </button>
            ))}
          </div>
          <PersonPicker who={who} onChange={setWho} />
        </div>

        {tab === "chat" ? <ChatTab days={days} who={who} /> : <BackgroundTab days={days} who={who} />}
      </div>
    </>
  );
}

function PersonPicker({ who, onChange }: { who: string; onChange: (w: string) => void }) {
  const { t } = useI18n();
  return (
    <label className="flex items-center gap-2 text-sm text-[var(--color-ink-700)]">
      {t({ en: "Who", ro: "Cine" })}
      <select className={select} value={who} onChange={(e) => onChange(e.target.value)}>
        <option value={ME}>{t({ en: "Me", ro: "Eu" })}</option>
        <option value="all">{t({ en: "The whole team", ro: "Toată echipa" })}</option>
        {PEOPLE.filter((p) => p !== ME).map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </select>
    </label>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "warn" }) {
  return (
    <div className={`${card} !p-4`}>
      <p className="text-xs text-[var(--color-ink-500)]">{label}</p>
      <p className={`mt-1 font-mono text-xl font-semibold ${tone === "warn" ? "text-[var(--color-warn)]" : "text-[var(--color-ink-900)]"}`}>{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-[var(--color-ink-500)]">{sub}</p> : null}
    </div>
  );
}

function ChatTab({ days, who }: { days: number; who: string }) {
  const { t, lang } = useI18n();
  const rows = useMemo(() => turnsFor(days, who), [days, who]);
  const s = useMemo(() => summary(rows), [rows]);
  if (!rows.length) return <Empty />;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label={t({ en: "Messages", ro: "Mesaje" })} value={String(s.turns)} />
        <Tile label={t({ en: "Answer time", ro: "Timp de răspuns" })} value={msText(s.p50Ms, lang)} sub={`${t({ en: "typical · slow", ro: "tipic · lent" })} ${msText(s.p95Ms, lang)}`} />
        <Tile label={t({ en: "To the first word", ro: "Până la primul cuvânt" })} value={msText(s.p50FirstMs, lang)} sub={t({ en: "typical", ro: "tipic" })} />
        <Tile label={t({ en: "Context", ro: "Context" })} value={tokText(s.avgContext, lang)} sub={`${t({ en: "tokens on average · p95", ro: "tokeni în medie · p95" })} ${tokText(s.p95Context, lang)}`} />
        <Tile label={t({ en: "Tools used", ro: "Unelte folosite" })} value={String(s.toolCount)} sub={`${t({ en: "errors", ro: "erori" })} ${pct(s.toolErrorRate, lang)}`} />
        <Tile label={t({ en: "Cost", ro: "Cost" })} value={usd(s.usd, lang)} sub={t({ en: "the conversation model only", ro: "doar modelul conversației" })} />
        <Tile label={t({ en: "Flagged", ro: "Semnalate" })} value={String(s.flagged)} sub={t({ en: "text giving the assistant orders", ro: "text care dă ordine asistentului" })} tone={s.flagged ? "warn" : undefined} />
        <Tile
          label={t({ en: "Changes after suspect text", ro: "Modificări după text suspect" })}
          value={String(s.tainted)}
          sub={t({ en: "asked for after such text", ro: "cerute după un astfel de text" })}
          tone={s.tainted ? "warn" : undefined}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}>
          <h2 className="mb-3 text-base font-semibold">{t({ en: "Answer time per day", ro: "Timp de răspuns pe zile" })}</h2>
          <LatencyChart days={s.byDay} />
        </section>
        <section className={card}>
          <h2 className="mb-3 text-base font-semibold">{t({ en: "Time against context size", ro: "Timp față de mărimea contextului" })}</h2>
          <ScatterChart points={s.scatter} />
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
        <section className={card}>
          <h2 className="mb-3 text-base font-semibold">{t({ en: "Most used tools", ro: "Uneltele cele mai folosite" })}</h2>
          <ToolBars tools={s.topTools} />
        </section>
        <section className={card}>
          <h2 className="mb-3 text-base font-semibold">{t({ en: "In short", ro: "Pe scurt" })}</h2>
          <Breakdown title={t({ en: "Difficulty", ro: "Dificultate" })} counts={s.byDifficulty} names={DIFF_LABEL} order={["simplu", "mediu", "complex"]} />
          <Breakdown title={t({ en: "How it ended", ro: "Cum s-a terminat" })} counts={s.byStop} names={STOP} />
          <Breakdown title={t({ en: "From where", ro: "De unde" })} counts={s.bySurface} names={SURFACE} />
        </section>
      </div>

      <TurnsTable rows={rows} team={who !== ME} />
    </div>
  );
}

function Breakdown({ title, counts, names, order }: { title: string; counts: Record<string, number>; names: Record<string, Bi>; order?: string[] }) {
  const { lang } = useI18n();
  const keys = order ? order.filter((k) => counts[k]) : Object.keys(counts).sort((a, b) => counts[b]! - counts[a]!);
  if (!keys.length) return null;
  return (
    <div className="mb-3">
      <p className="text-xs font-medium text-[var(--color-ink-500)]">{title}</p>
      <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-4 text-sm">
        {keys.map((k) => (
          <Fragment key={k}>
            <dt className="text-[var(--color-ink-700)]">{name(names, k, lang)}</dt>
            <dd className="text-right font-mono">{counts[k]}</dd>
          </Fragment>
        ))}
      </dl>
    </div>
  );
}

function TurnsTable({ rows, team }: { rows: MonitorTurn[]; team: boolean }) {
  const { t, lang } = useI18n();
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [difficulty, setDifficulty] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(25);
  const list = rows.filter((r) => (!flaggedOnly || r.signals.length > 0) && (!difficulty || r.difficulty === difficulty));
  return (
    <section className={card}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-base font-semibold">{t({ en: "Messages", ro: "Mesaje" })}</h2>
        <select className={select} value={difficulty} onChange={(e) => setDifficulty(e.target.value)} aria-label={t({ en: "Difficulty", ro: "Dificultate" })}>
          <option value="">{t({ en: "Any difficulty", ro: "Orice dificultate" })}</option>
          {(["simplu", "mediu", "complex"] as const).map((d) => (
            <option key={d} value={d}>
              {t(DIFF_LABEL[d]!)}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={flaggedOnly} onChange={(e) => setFlaggedOnly(e.target.checked)} />
          {t({ en: "Flagged only", ro: "Doar semnalate" })}
        </label>
      </div>
      {list.length === 0 ? (
        <Empty />
      ) : (
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead className="text-xs text-[var(--color-ink-500)]">
              <tr>
                <th className="py-2 pr-3 font-medium">{t({ en: "When", ro: "Când" })}</th>
                {team ? <th className="py-2 pr-3 font-medium">{t({ en: "Who", ro: "Cine" })}</th> : null}
                <th className="py-2 pr-3 font-medium">{t({ en: "Message", ro: "Mesaj" })}</th>
                <th className="py-2 pr-3 font-medium">{t({ en: "Difficulty", ro: "Dificultate" })}</th>
                <th className="py-2 pr-3 text-right font-medium">{t({ en: "Steps", ro: "Pași" })}</th>
                <th className="py-2 pr-3 text-right font-medium">{t({ en: "Tools", ro: "Unelte" })}</th>
                <th className="py-2 pr-3 text-right font-medium">{t({ en: "Context", ro: "Context" })}</th>
                <th className="py-2 pr-3 text-right font-medium">{t({ en: "First word", ro: "Primul cuvânt" })}</th>
                <th className="py-2 pr-3 text-right font-medium">{t({ en: "Total", ro: "Total" })}</th>
                <th className="py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {list.slice(0, shown).map((r) => (
                <Fragment key={r.id}>
                  <tr className="cursor-pointer border-t border-[var(--color-ink-100)] hover:bg-[var(--color-ink-50)]" onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id}>
                    <td className="whitespace-nowrap py-2 pr-3 font-mono text-xs">{atText(r.at)}</td>
                    {team ? <td className="max-w-[10rem] truncate py-2 pr-3 text-xs">{r.owner}</td> : null}
                    {/* Plain text on purpose: it can come from anyone. */}
                    <td className="max-w-[18rem] truncate py-2 pr-3">
                      {r.kind === "confirm" ? (
                        <span className="text-[var(--color-ink-500)]">{t({ en: "(confirmation)", ro: "(confirmare)" })}</span>
                      ) : (
                        r.preview[lang] || <span className="text-[var(--color-ink-500)]">—</span>
                      )}
                    </td>
                    <td className="py-2 pr-3">{t(DIFF_LABEL[r.difficulty]!)}</td>
                    <td className="py-2 pr-3 text-right font-mono">{r.steps}</td>
                    <td className="py-2 pr-3 text-right font-mono">
                      {r.tools.length}
                      {r.toolErrors ? <span className="text-[var(--color-danger)]">/{r.toolErrors}✕</span> : null}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">{tokText(r.contextTokens, lang)}</td>
                    <td className="py-2 pr-3 text-right font-mono">{msText(r.firstEventMs, lang)}</td>
                    <td className="py-2 pr-3 text-right font-mono">{msText(r.totalMs, lang)}</td>
                    <td className="py-2 text-xs">
                      {r.tainted ? (
                        <span className="rounded bg-[var(--color-danger-tint)] px-1.5 py-0.5 text-[var(--color-danger)]">⚠ {t({ en: "change after suspect text", ro: "modificare după text suspect" })}</span>
                      ) : r.signals.length ? (
                        <span className="rounded bg-[var(--color-warn-tint)] px-1.5 py-0.5 text-[var(--color-warn)]">⚠ {t({ en: "flagged", ro: "semnalat" })}</span>
                      ) : r.stop !== "end_turn" ? (
                        <span className="text-[var(--color-ink-500)]">{name(STOP, r.stop, lang)}</span>
                      ) : null}
                    </td>
                  </tr>
                  {open === r.id ? (
                    <tr>
                      <td colSpan={team ? 10 : 9} className="bg-[var(--color-ink-50)] p-4">
                        <TurnDetail t={r} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.length > shown ? (
        <button onClick={() => setShown((n) => n + 25)} className="mt-3 min-h-9 rounded-[var(--radius-md)] border border-[var(--color-ink-200)] px-3 text-sm hover:bg-[var(--color-ink-50)]">
          {t({ en: "More", ro: "Mai multe" })}
        </button>
      ) : null}
    </section>
  );
}

/** One turn: where the time went (begin, each model step, the tools), tokens and signals. */
function TurnDetail({ t: turn }: { t: MonitorTurn }) {
  const { t, lang } = useI18n();
  const total = Math.max(turn.totalMs, 1);
  const bar = (ms: number, color: string, label: string) => (
    <div className="grid grid-cols-[8rem_1fr_4.5rem] items-center gap-3 text-xs">
      <span className="text-[var(--color-ink-700)]">{label}</span>
      <span className="h-2.5 rounded-r-[4px]" style={{ width: `${Math.max(1, (ms / total) * 100)}%`, background: color }} />
      <span className="text-right font-mono">{msText(ms, lang)}</span>
    </div>
  );
  const other = Math.max(0, turn.totalMs - turn.beginMs - turn.modelMs - turn.toolMs - (turn.titleMs ?? 0));
  const attached = [
    turn.attachments.files ? `${turn.attachments.files} ${t({ en: "files", ro: "fișiere" })}` : null,
    turn.attachments.pageChars ? t({ en: "page", ro: "pagină" }) : null,
    turn.attachments.screen ? t({ en: "screen", ro: "ecran" }) : null,
    turn.attachments.scope ? t({ en: "card", ro: "card" }) : null,
  ].filter(Boolean);
  const contextText = lang === "ro" ? turn.contextTokens.toLocaleString("ro-RO") : turn.contextTokens.toLocaleString("en-US");
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[var(--color-ink-500)]">
          {t({ en: "Where the time went", ro: "Unde a mers timpul" })} ({msText(turn.totalMs, lang)})
        </p>
        {bar(turn.beginMs, "var(--color-ink-400)", t({ en: "Start", ro: "Pornire" }))}
        {bar(turn.modelMs, "#257de0", `${t({ en: "Model", ro: "Model" })} (${turn.steps} ${t({ en: "steps", ro: "pași" })})`)}
        {bar(turn.toolMs, "#f47230", t({ en: "Tools", ro: "Unelte" }))}
        {turn.titleMs ? bar(turn.titleMs, "var(--color-ink-300)", t({ en: "Title", ro: "Titlu" })) : null}
        {other > 0 ? bar(other, "var(--color-ink-200)", t({ en: "The rest", ro: "Restul" })) : null}
        <p className="pt-2 text-xs text-[var(--color-ink-500)]">
          {name(SURFACE, turn.surface, lang)} · {turn.model} ({turn.tier}, {turn.effort}) · {name(STOP, turn.stop, lang)} · {t({ en: "score", ro: "scor" })} {turn.difficultyScore}
        </p>
      </div>
      <div className="space-y-3 text-xs">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
          <dt className="text-[var(--color-ink-500)]">{t({ en: "Context (largest step)", ro: "Context (cel mai mare pas)" })}</dt>
          <dd className="font-mono">
            {contextText} {t({ en: "tokens", ro: "tokeni" })}
          </dd>
          <dt className="text-[var(--color-ink-500)]">{t({ en: "Input / from cache / written to cache", ro: "Intrare / din cache / scris în cache" })}</dt>
          <dd className="font-mono">
            {tokText(turn.inputTokens, lang)} / {tokText(turn.cacheReadTokens, lang)} / {tokText(turn.cacheWriteTokens, lang)}
          </dd>
          <dt className="text-[var(--color-ink-500)]">{t({ en: "Output", ro: "Ieșire" })}</dt>
          <dd className="font-mono">{tokText(turn.outputTokens, lang)}</dd>
          <dt className="text-[var(--color-ink-500)]">{t({ en: "History", ro: "Istoric" })}</dt>
          <dd className="font-mono">
            {turn.historyMessages} {t({ en: "messages", ro: "mesaje" })}
          </dd>
          <dt className="text-[var(--color-ink-500)]">{t({ en: "Attached", ro: "Atașate" })}</dt>
          <dd>{attached.join(", ") || t({ en: "nothing", ro: "nimic" })}</dd>
          <dt className="text-[var(--color-ink-500)]">{t({ en: "Changes", ro: "Modificări" })}</dt>
          <dd>
            {turn.writesProposed} {t({ en: "asked", ro: "cerute" })} · {turn.writesApproved} {t({ en: "confirmed", ro: "confirmate" })} · {turn.writesDeclined} {t({ en: "declined", ro: "refuzate" })}
          </dd>
          <dt className="text-[var(--color-ink-500)]">{t({ en: "Cost", ro: "Cost" })}</dt>
          <dd className="font-mono">{usd(turn.usd, lang)}</dd>
        </dl>
        {turn.tools.length ? (
          <div>
            <p className="font-medium text-[var(--color-ink-500)]">{t({ en: "Tools", ro: "Unelte" })}</p>
            <ul className="mt-1 space-y-0.5 font-mono">
              {turn.tools.map((x, i) => (
                <li key={i} className={x.ok ? "" : "text-[var(--color-danger)]"}>
                  {t({ en: "step", ro: "pas" })} {x.step + 1} · {x.tool} · {msText(x.ms, lang)}
                  {x.ok ? "" : ` · ${t({ en: "error", ro: "eroare" })}`}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {turn.signals.length ? (
          <div className="rounded-[var(--radius-md)] bg-[var(--color-warn-tint)] p-2">
            <p className="font-medium text-[var(--color-warn)]">⚠ {t({ en: "Text giving the assistant orders", ro: "Text care dă ordine asistentului" })}</p>
            <ul className="mt-1 space-y-0.5">
              {turn.signals.map((s, i) => (
                <li key={i}>
                  {sourceText(s.source, lang)}: {name(SIGNAL, s.signal, lang)}
                </li>
              ))}
            </ul>
            {turn.tainted ? (
              <p className="mt-1">{t({ en: "A change was asked for after it; the confirmation popup showed a warning.", ro: "După el s-a cerut o modificare; fereastra de confirmare a avut un avertisment." })}</p>
            ) : null}
          </div>
        ) : null}
        <DemoInside turn={turn} />
      </div>
    </div>
  );
}

/**
 * Demo only: what the checks above worked on. The real row keeps no outside text and no
 * unredacted message; the demo shows them so the core functions can be seen at work.
 */
function DemoInside({ turn }: { turn: MonitorTurn }) {
  const { t, lang } = useI18n();
  const outside = turn.outside.filter((o) => o.source !== "user");
  if (!turn.typed && !outside.length) return null;
  return (
    <details className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-ink-200)] p-2">
      <summary className="cursor-pointer select-none font-medium text-[var(--color-ink-700)]">{t({ en: "Demo: what the checks worked on", ro: "Demo: pe ce au lucrat verificările" })}</summary>
      {turn.typed ? (
        <div className="mt-2 space-y-1">
          <p className="text-[var(--color-ink-500)]">{t({ en: "Typed by the user", ro: "Scris de utilizator" })}</p>
          <code className="block rounded-[var(--radius-sm)] bg-[var(--color-surface)] p-2 font-mono">{turn.typed[lang]}</code>
          <p className="text-[var(--color-ink-500)]">{t({ en: "What the model and the row got (redactSecrets)", ro: "Ce au primit modelul și rândul (redactSecrets)" })}</p>
          <code className="block rounded-[var(--radius-sm)] bg-[var(--color-surface)] p-2 font-mono">{turn.preview[lang]}</code>
        </div>
      ) : null}
      {outside.map((o, i) => (
        <div key={i} className="mt-2 space-y-1">
          <p className="text-[var(--color-ink-500)]">
            {sourceText(o.source, lang)}, {t({ en: "as the model read it (fenceUntrusted)", ro: "cum l-a citit modelul (fenceUntrusted)" })}
          </p>
          <pre className="overflow-x-auto whitespace-pre-wrap rounded-[var(--radius-sm)] bg-[var(--color-surface)] p-2 font-mono">{fenceUntrusted(o.text)}</pre>
        </div>
      ))}
    </details>
  );
}

function BackgroundTab({ days, who }: { days: number; who: string }) {
  const { t, lang } = useI18n();
  const b = useMemo(() => background(days, who), [days, who]);
  if (b.calls === 0) return <Empty text={t({ en: "No background calls in this period.", ro: "Niciun apel în fundal în perioada aleasă." })} />;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label={t({ en: "Calls", ro: "Apeluri" })} value={String(b.calls)} />
        <Tile label={t({ en: "Duration", ro: "Durată" })} value={msText(b.p50Ms, lang)} sub={`${t({ en: "typical · slow", ro: "tipic · lent" })} ${msText(b.p95Ms, lang)}`} />
        <Tile label={t({ en: "Failed", ro: "Eșuate" })} value={String(b.failures)} tone={b.failures ? "warn" : undefined} />
        <Tile label={t({ en: "Cost", ro: "Cost" })} value={usd(b.usd, lang)} />
      </div>
      <section className={card}>
        <h2 className="mb-3 text-base font-semibold">{t({ en: "By type", ro: "Pe tipuri" })}</h2>
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead className="text-xs text-[var(--color-ink-500)]">
              <tr>
                <th className="py-2 pr-3 font-medium">{t({ en: "What", ro: "Ce" })}</th>
                <th className="py-2 pr-3 text-right font-medium">{t({ en: "Calls", ro: "Apeluri" })}</th>
                <th className="py-2 pr-3 text-right font-medium">{t({ en: "Typical", ro: "Tipic" })}</th>
                <th className="py-2 pr-3 text-right font-medium">{t({ en: "Slow", ro: "Lent" })}</th>
                <th className="py-2 pr-3 text-right font-medium">{t({ en: "Average context", ro: "Context mediu" })}</th>
                <th className="py-2 pr-3 text-right font-medium">{t({ en: "Average output", ro: "Ieșire medie" })}</th>
                <th className="py-2 pr-3 text-right font-medium">{t({ en: "Failed", ro: "Eșuate" })}</th>
                <th className="py-2 text-right font-medium">{t({ en: "Cost", ro: "Cost" })}</th>
              </tr>
            </thead>
            <tbody>
              {b.byPurpose.map((p) => (
                <tr key={p.purpose} className="border-t border-[var(--color-ink-100)]">
                  <td className="py-2 pr-3">{name(PURPOSE, p.purpose, lang)}</td>
                  <td className="py-2 pr-3 text-right font-mono">{p.n}</td>
                  <td className="py-2 pr-3 text-right font-mono">{msText(p.p50Ms, lang)}</td>
                  <td className="py-2 pr-3 text-right font-mono">{msText(p.p95Ms, lang)}</td>
                  <td className="py-2 pr-3 text-right font-mono">{tokText(p.avgInput, lang)}</td>
                  <td className="py-2 pr-3 text-right font-mono">{tokText(p.avgOutput, lang)}</td>
                  <td className={`py-2 pr-3 text-right font-mono ${p.failures ? "text-[var(--color-danger)]" : ""}`}>{p.failures}</td>
                  <td className="py-2 text-right font-mono">{usd(p.usd, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-[var(--color-ink-500)]">
          {t({
            en: "Web search and prospecting are logged per job, with no time per call (“—”).",
            ro: "Căutarea pe web și prospectarea se înregistrează adunate pe lucrare, fără durată pe apel („—”).",
          })}
        </p>
      </section>
      <section className={card}>
        <h2 className="mb-3 text-base font-semibold">{t({ en: "Latest calls", ro: "Ultimele apeluri" })}</h2>
        <ul className="divide-y divide-[var(--color-ink-100)] text-sm">
          {b.recent.map((r) => (
            <li key={r.id} className="grid grid-cols-[6.5rem_1fr_auto_auto] items-center gap-3 py-1.5">
              <span className="font-mono text-xs">{atText(r.at)}</span>
              <span className="truncate">
                {name(PURPOSE, r.purpose, lang)}
                {who !== ME ? <span className="text-[var(--color-ink-500)]"> · {r.owner}</span> : null}
              </span>
              <span className="font-mono text-xs">
                {tokText(r.input, lang)} → {tokText(r.output, lang)}
              </span>
              <span className={`w-16 text-right font-mono text-xs ${r.ok ? "" : "text-[var(--color-danger)]"}`}>{r.ok ? msText(r.ms, lang) : t({ en: "failed", ro: "eșuat" })}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

