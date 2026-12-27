import { useMemo, useState } from "react";
import { Mic, Volume2 } from "lucide-react";
import { SectionHeader, StatusPill } from "@agent-vali/ui";
import { buildLexicon, correctTranscript, foldPhonetic, needsCheck, scoreTranscript } from "@core/voice_lexicon";
import { answerHint, guardedText, readAnswer, wordsOf, type Asked } from "@core/voice_answer";
import { chunkForSpeech, sayRo } from "@core/voice_say";
import { utteranceDeadlineMs, wordCount } from "@core/voice_turn";
import { useI18n } from "../i18n";
import { Panel } from "../components/ui";
import { LEXICON, VOICE_SAMPLES } from "../data/agent";
import { CoreNote } from "./quotes";

/** The demo's own small intent table (the app's command list stays private). */
const INTENTS: Array<{ words: string[]; en: string; ro: string; reply: (t: string) => string }> = [
  { words: ["cere", "pret"], en: "Ask a supplier for a price", ro: "Cerere de preț la furnizor", reply: (t) => `Pregătesc cererea de preț: ${t}. O trimit după ce confirmi.` },
  { words: ["deschide"], en: "Open a record", ro: "Deschide o înregistrare", reply: (t) => `Deschid: ${t}.` },
  { words: ["comenzi"], en: "Look up orders", ro: "Caută comenzi", reply: () => "Ai 2 comenzi întârziate, cu 3 zile în medie." },
  { words: ["livrare"], en: "Note a lead time", ro: "Notează un termen", reply: (t) => `Am notat: ${t}.` },
];

type Rec = { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void };

export function VoicePage() {
  const { t } = useI18n();
  const [text, setText] = useState(VOICE_SAMPLES[0]!);
  const [listening, setListening] = useState(false);
  const lex = useMemo(() => buildLexicon(LEXICON), []);
  const asked: Asked[] = [{ guarded: guardedText("Trimite oferta către Brutăria Valea Verde"), open: true }];

  const fixed = correctTranscript(text, lex);
  const score = scoreTranscript(fixed.text, lex);
  const check = needsCheck({ confidence: 0.82, corrections: fixed.corrections.length, text: fixed.text });
  const answer = readAnswer(text, asked);
  const words = new Set(wordsOf(fixed.text));
  const intent = answer.kind === "none" ? INTENTS.find((i) => i.words.every((w) => words.has(w))) : undefined;
  const reply = answer.kind === "decide"
    ? "Bine, trimit oferta."
    : answer.kind === "needsName"
      ? `Asta trimite un email. ${answerHint(asked)}`
      : intent
        ? intent.reply(fixed.text)
        : "Nu am înțeles. Poți repeta?";
  const said = sayRo(reply);

  const Recognition = (window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }).SpeechRecognition
    ?? (window as unknown as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition;
  const listen = () => {
    if (!Recognition) return;
    const r = new Recognition();
    r.lang = "ro-RO";
    r.interimResults = false;
    r.onresult = (e) => setText(e.results[0]?.[0]?.transcript ?? "");
    r.onend = () => setListening(false);
    setListening(true);
    r.start();
  };
  const speak = () => {
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(said);
    u.lang = "ro-RO";
    window.speechSynthesis.speak(u);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow={t({ en: "Voice", ro: "Voce" })}
        title={t({ en: "Romanian voice commands", ro: "Comenzi vocale în română" })}
        meta={t({
          en: "Speech recognition mishears names. The transcript is corrected against the names the app knows, by how they sound in Romanian. Anything that can't be undone needs “da, Vali”, not just “da”.",
          ro: "Recunoașterea vocală aude greșit numele. Transcrierea e corectată după numele pe care le știe aplicația, după cum sună în română. Ce nu se poate anula cere „da, Vali”, nu doar „da”.",
        })}
      />
      <CoreNote files="voice_lexicon.ts · voice_answer.ts · voice_say.ts · voice_turn.ts" />

      <Panel title={t({ en: "What was heard", ro: "Ce s-a auzit" })}>
        <div className="flex flex-wrap gap-2">
          <input value={text} onChange={(e) => setText(e.target.value)} className="h-10 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-3 text-sm" aria-label={t({ en: "Transcript", ro: "Transcriere" })} />
          {Recognition && (
            <button onClick={listen} disabled={listening} className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-brand-500)] px-3 text-sm font-medium text-white disabled:opacity-60">
              <Mic className="size-4" aria-hidden /> {listening ? t({ en: "Listening…", ro: "Ascult…" }) : t({ en: "Speak", ro: "Vorbește" })}
            </button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {VOICE_SAMPLES.map((s) => (
            <button key={s} onClick={() => setText(s)} className="rounded-full border border-[var(--color-ink-200)] px-3 py-1 text-xs text-[var(--color-ink-700)] hover:bg-[var(--color-ink-100)]">„{s}”</button>
          ))}
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t({ en: "Corrected transcript", ro: "Transcriere corectată" })} meta={`score ${score.toFixed(2)}`}>
          <p className="text-base text-[var(--color-ink-900)]">{fixed.text}</p>
          <ul className="mt-2 space-y-1 text-xs text-[var(--color-ink-700)]">
            {fixed.corrections.length === 0 && <li className="text-[var(--color-ink-500)]">{t({ en: "No name needed correcting.", ro: "Niciun nume de corectat." })}</li>}
            {fixed.corrections.map((c) => (
              <li key={c.heard}>
                „{c.heard}” → <b>{c.to}</b> <span className="text-[var(--color-ink-500)]">({c.kind}; {t({ en: "sound key", ro: "cheie fonetică" })} <span className="font-mono">{foldPhonetic(c.heard.replace(/\s+/g, ""))}</span> ≈ <span className="font-mono">{foldPhonetic(c.to)}</span>)</span>
              </li>
            ))}
          </ul>
          {check && <div className="mt-2"><StatusPill tone="warn">{t({ en: "Shown for a check before acting", ro: "Arătat pentru verificare înainte de acțiune" })}</StatusPill></div>}
        </Panel>

        <Panel title={t({ en: "What happens", ro: "Ce se întâmplă" })}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-[var(--color-ink-500)]">{t({ en: "Open popup", ro: "Fereastră deschisă" })}</dt>
            <dd>{t({ en: "“Send the offer to Brutăria Valea Verde” (sends an email: guarded)", ro: "„Trimite oferta către Brutăria Valea Verde” (trimite un email: protejat)" })}</dd>
            <dt className="text-[var(--color-ink-500)]">{t({ en: "Answer to the popup", ro: "Răspuns la fereastră" })}</dt>
            <dd className="font-mono text-xs">{answer.kind}{answer.kind === "decide" ? ` → ${answer.decisions.map((d) => (d.approve ? "approve" : "decline")).join(", ")}` : ""}</dd>
            <dt className="text-[var(--color-ink-500)]">{t({ en: "Command", ro: "Comandă" })}</dt>
            <dd>{intent ? t(intent) : "–"}</dd>
          </dl>
          <div className="mt-3 rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] p-3 text-sm">
            <div className="text-xs text-[var(--color-ink-500)]">{t({ en: "Reply as written", ro: "Răspunsul scris" })}</div>
            <div>{reply}</div>
            <div className="mt-2 text-xs text-[var(--color-ink-500)]">{t({ en: "As the voice reads it (sayRo)", ro: "Cum îl citește vocea (sayRo)" })}</div>
            <div className="font-medium">{said}</div>
            <div className="mt-2 text-xs text-[var(--color-ink-500)]">
              {chunkForSpeech(said).length} {t({ en: "chunk(s)", ro: "bucăți" })} · {wordCount(said)} {t({ en: "words", ro: "cuvinte" })} · {t({ en: "give up after", ro: "renunță după" })} {Math.round(utteranceDeadlineMs(said) / 100) / 10} s
            </div>
          </div>
          {"speechSynthesis" in window && (
            <button onClick={speak} className="mt-3 inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-ink-200)] px-3 text-sm hover:bg-[var(--color-ink-100)]">
              <Volume2 className="size-4" aria-hidden /> {t({ en: "Play it", ro: "Redă" })}
            </button>
          )}
        </Panel>
      </div>
    </div>
  );
}
