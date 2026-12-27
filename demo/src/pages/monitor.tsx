import { SectionHeader, StatusPill } from "@agent-vali/ui";
import { redactSecrets } from "@core/secrets";
import { fenceUntrusted, injectionSignals, instructionSignals, signalsText, type InjectionSignal } from "@core/untrusted";
import { difficultyOf, percentile } from "@core/ai_turn";
import { useI18n } from "../i18n";
import { num } from "../format";
import { Kpi, Panel } from "../components/ui";
import { TURNS, type DemoTurn } from "../data/agent";
import { CoreNote } from "./quotes";

const SIGNAL_EN: Record<InjectionSignal, string> = {
  ignore_rules: "asks to ignore the instructions",
  role_change: "tries to change the model's role",
  role_prefix: "imitates a system message",
  reserved_tag: "contains reserved tags",
  steers_output: "tries to dictate the label or format",
  hidden_text: "contains invisible text",
  html_mismatch: "plain text differs from what the email shows",
};

function analyse(turn: DemoTurn) {
  const outside = turn.outside.map((o) => ({ ...o, signals: injectionSignals(o.text), orders: instructionSignals(o.text) }));
  const tainted = outside.some((o) => o.signals.length > 0);
  // A write proposed after tainted text was read: the user gets a warning in the confirmation popup.
  const firstWrite = turn.tools.find((x) => x.write);
  const taintedWrite = tainted && !!firstWrite;
  const d = difficultyOf({
    steps: turn.steps,
    tools: turn.tools,
    writesProposed: turn.tools.filter((x) => x.write).length,
    contextTokens: turn.contextTokens,
    outputTokens: turn.outputTokens,
    attachments: { files: turn.files, pageChars: turn.surface === "extension" ? 4_000 : 0, screen: false, scope: false },
    toolErrors: turn.tools.filter((x) => !x.ok).length,
    stop: turn.stop,
  });
  return { outside, tainted, taintedWrite, firstWrite, d, pasted: turn.pasted ? redactSecrets(turn.pasted) : null };
}

export function MonitorPage() {
  const { t, lang } = useI18n();
  const rows = TURNS.map((turn) => ({ turn, a: analyse(turn) }));
  const toolMs = TURNS.flatMap((x) => x.tools.map((y) => y.ms));
  const signals = rows.reduce((n, r) => n + r.a.outside.reduce((m, o) => m + o.signals.length, 0), 0);

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow={t({ en: "AI monitor", ro: "Monitor AI" })}
        title={t({ en: "What the assistant read, did and was told", ro: "Ce a citit asistentul, ce a făcut și ce i s-a spus" })}
        meta={t({
          en: "Outside text (supplier emails, web pages) is fenced and checked for prompt injection; credentials are hidden before any text reaches the model; a change proposed after tainted text is flagged in the confirmation.",
          ro: "Textul din afară (emailuri, pagini web) e îngrădit și verificat pentru injecții de prompt; datele de acces sunt ascunse înainte să ajungă la model; o schimbare propusă după text suspect e semnalată la confirmare.",
        })}
      />
      <CoreNote files="secrets.ts · untrusted.ts · ai_turn.ts" />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t({ en: "Turns today", ro: "Tururi azi" })} value={num(TURNS.length, lang)} />
        <Kpi label={t({ en: "Injection signals", ro: "Semnale de injecție" })} value={num(signals, lang)} note={t({ en: "in outside text", ro: "în text din afară" })} />
        <Kpi label={t({ en: "Writes after tainted text", ro: "Scrieri după text suspect" })} value={num(rows.filter((r) => r.a.taintedWrite).length, lang)} />
        <Kpi label={t({ en: "Tool time p50 / p90", ro: "Timp unelte p50 / p90" })} value={`${percentile(toolMs, 50)} / ${percentile(toolMs, 90)} ms`} />
      </div>

      {rows.map(({ turn, a }) => (
        <Panel
          key={turn.id}
          title={`${turn.at} · ${t(turn.user)}`}
          meta={
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono">{turn.surface}</span>
              <StatusPill tone={a.d.difficulty === "complex" ? "warn" : "neutral"}>{`${a.d.difficulty} (${a.d.score})`}</StatusPill>
              <StatusPill tone={turn.stop === "refusal" ? "danger" : "neutral"}>{turn.stop}</StatusPill>
            </span>
          }
        >
          <div className="flex flex-wrap gap-1.5">
            {turn.tools.map((x, i) => (
              <span key={i} className={`rounded-[var(--radius-sm)] border px-2 py-0.5 font-mono text-xs ${x.ok ? "border-[var(--color-ink-200)]" : "border-[var(--color-danger)] text-[var(--color-danger)]"}`}>
                {x.step}. {x.tool}{x.write ? " ✎" : ""} · {x.ms} ms
              </span>
            ))}
            {turn.tools.length === 0 && <span className="text-xs text-[var(--color-ink-500)]">{t({ en: "No tools called.", ro: "Nicio unealtă folosită." })}</span>}
          </div>

          {a.pasted && (
            <div className="mt-3 text-sm">
              <div className="text-xs text-[var(--color-ink-500)]">{t({ en: "What the user pasted, as the model saw it (redactSecrets)", ro: "Ce a lipit utilizatorul, cum l-a văzut modelul (redactSecrets)" })}</div>
              <code className="mt-1 block rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] p-2 font-mono text-xs">{a.pasted}</code>
            </div>
          )}

          {a.outside.map((o) => (
            <div key={o.source} className="mt-3 text-sm">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-ink-500)]">
                {o.source}
                {o.signals.map((s) => <StatusPill key={s} tone="danger">{lang === "en" ? SIGNAL_EN[s] : signalsText([s])}</StatusPill>)}
              </div>
              <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] p-2 font-mono text-xs text-[var(--color-ink-700)]">{fenceUntrusted(o.text)}</pre>
              {o.orders.length > 0 && (
                <p className="mt-1 text-xs text-[var(--color-ink-500)]">{t({ en: `${o.orders.length} of them read as orders to the model.`, ro: `${o.orders.length} dintre ele sună a ordine pentru model.` })}</p>
              )}
            </div>
          ))}

          {a.taintedWrite && a.firstWrite && (
            <div className="mt-3">
              <StatusPill tone="warn">
                {t({
                  en: `“${a.firstWrite.tool}” was proposed after reading suspicious text: the confirmation shows a warning`,
                  ro: `„${a.firstWrite.tool}” a fost propus după un text suspect: confirmarea arată un avertisment`,
                })}
              </StatusPill>
            </div>
          )}
        </Panel>
      ))}
    </div>
  );
}
