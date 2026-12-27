import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertCircle, ArrowLeft, ArrowUp, Mic, MicOff, RotateCcw, Square, Target, Volume2, VolumeX } from "lucide-react";
import { cn } from "@agent-vali/ui";
import { buildLexicon, correctTranscript, needsCheck } from "@core/voice_lexicon";
import { answerHint, guardedText, readAnswer, wordsOf, type Asked } from "@core/voice_answer";
import { chunkForSpeech, sayRo } from "@core/voice_say";
import { speechEnvelope, SILENT, type Interaction, type Levels, type RingState } from "@core/voice";
import { utteranceDeadlineMs, wordCount } from "@core/voice_turn";
import { useI18n } from "../i18n";
import { href } from "../router";
import { LangToggle } from "../components/shell";
import { Ring } from "../components/voice/ring";
import { KpiStrip } from "../components/voice/kpi-strip";
import { LEXICON, VOICE_SAMPLES } from "../data/agent";

/** Fine static grain over the dark ground, so the ring's glow doesn't show colour banding. */
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 0.92 0 0 0 0 0.85 0 0 0 0.55 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

/** Dark-page control: quiet outline, orange focus. */
const darkButton =
  "inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-night-line)] px-3 text-sm font-medium text-[var(--color-night-text)] transition-colors hover:bg-[var(--color-night-800)] focus-visible:outline-[var(--color-night-accent)] disabled:cursor-not-allowed disabled:opacity-50";

/** The demo's own small command table (the app's command list stays private). */
const INTENTS: Array<{ words: string[]; reply: (text: string) => string }> = [
  { words: ["cere", "pret"], reply: (x) => `Pregătesc cererea de preț: ${x}. O trimit după ce confirmi.` },
  { words: ["deschide"], reply: (x) => `Deschid: ${x}.` },
  { words: ["comenzi"], reply: () => "Ai 2 comenzi întârziate, cu 3 zile în medie." },
  { words: ["livrare"], reply: (x) => `Am notat: ${x}.` },
  { words: ["livrari"], reply: () => "Azi ajunge o livrare: 12 manometre de la Hidrotec, pentru Brutăria Valea Verde." },
  { words: ["oportunitati"], reply: () => "Ai 2 oportunități noi: Fabrica de Pâine Delta și Agroferm Câmpia." },
  { words: ["azi"], reply: () => "Azi ai 4 sarcini, 2 restante. Prima, la 9 și 30: apel cu Termoplast despre motoreductoare." },
  { words: ["oferte"], reply: () => "Săptămâna asta ai trimis 3 oferte. Una așteaptă răspuns de 5 zile." },
];

/** The popup waiting for an answer: it sends an email, so it needs "da, Vali". */
const POPUP = "Trimite oferta către Brutăria Valea Verde";

type Rec = {
  lang: string;
  interimResults: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }> & { isFinal?: boolean }> }) => void;
  onerror: () => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
};

type Turn = {
  heard: string;
  fixed: string;
  corrections: Array<{ heard: string; to: string; kind: string }>;
  reply: string;
  said: string;
  kind: string;
};

type Phase = "idle" | "listening" | "check" | "thinking" | "answered" | "speaking" | "error";

const getRecognition = () =>
  (window as unknown as { SpeechRecognition?: new () => Rec }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition;

/**
 * The voice-first home (apps/web app/(voice)): full screen, dark, the ring, what it heard
 * and answered, and a text field. Outside the sidebar shell. Spoken or typed text is
 * corrected by the real voice lexicon and answered by the real popup-answer rules.
 */
export function VoicePage() {
  const { t } = useI18n();
  const lex = useMemo(() => buildLexicon(LEXICON), []);
  const [input, setInput] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [heard, setHeard] = useState("");
  const [turn, setTurn] = useState<Turn | null>(null);
  const [popupOpen, setPopupOpen] = useState(true);
  const [voiceOn, setVoiceOn] = useState(true);
  const [touch, setTouch] = useState<Interaction>("none");
  const [problem, setProblem] = useState<string | null>(null);
  const recRef = useRef<Rec | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const word = useRef({ at: 0, len: 0 });
  const checkText = useRef("");
  const inputRef = useRef<HTMLInputElement>(null);

  const Recognition = typeof window === "undefined" ? undefined : getRecognition();
  const canListen = !!Recognition;
  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;
  const listening = phase === "listening";
  const speaking = phase === "speaking";
  const busy = phase === "thinking" || phase === "speaking";

  useEffect(() => () => {
    window.clearTimeout(timer.current);
    if (canSpeak) window.speechSynthesis.cancel();
  }, [canSpeak]);

  /** Fake mic levels while listening (the browser's recognizer gives no audio), word pulses while speaking. */
  const getLevels = useCallback((): Levels => {
    const now = performance.now();
    if (phase === "listening") {
      const wobble = 0.5 + 0.5 * Math.sin(now / 180) * Math.sin(now / 470);
      const level = 0.15 + 0.45 * wobble * Math.random();
      return { level, low: level * 0.9, mid: level, high: level * 0.6 };
    }
    if (phase === "speaking") return speechEnvelope(now - word.current.at, word.current.len);
    return SILENT;
  }, [phase]);

  const speak = useCallback(
    (text: string) => {
      if (!canSpeak || !voiceOn) {
        setPhase("answered");
        return;
      }
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ro-RO";
      const ro = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith("ro"));
      if (ro) u.voice = ro;
      u.onstart = () => setPhase("speaking");
      u.onboundary = (e) => {
        word.current = { at: performance.now(), len: e.charLength || 5 };
      };
      u.onend = () => setPhase("answered");
      u.onerror = () => setPhase("answered");
      setPhase("speaking");
      window.speechSynthesis.speak(u);
    },
    [canSpeak, voiceOn],
  );

  /** Runs the real rules on a turn and answers it. */
  const answer = useCallback(
    (text: string) => {
      const fixed = correctTranscript(text, lex);
      const asked: Asked[] = [{ guarded: guardedText(POPUP), open: popupOpen }];
      const a = readAnswer(fixed.text, asked);
      const words = new Set(wordsOf(fixed.text));
      const intent = a.kind === "none" ? INTENTS.find((i) => i.words.every((w) => words.has(w))) : undefined;
      let reply: string;
      if (a.kind === "decide") {
        const yes = a.decisions.every((d) => d.approve);
        reply = yes ? "Bine, trimit oferta." : "Bine, nu o trimit.";
        setPopupOpen(false);
      } else if (a.kind === "needsName") reply = `Asta trimite un email. ${answerHint(asked)}`;
      else reply = intent ? intent.reply(fixed.text) : "Nu am înțeles. Poți repeta?";
      const said = sayRo(reply);
      setTurn({ heard: text, fixed: fixed.text, corrections: fixed.corrections, reply, said, kind: a.kind });
      setPhase("thinking");
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => speak(said), 650);
    },
    [lex, popupOpen, speak],
  );

  /** A turn: spoken text with low confidence or corrected names is shown for a check first. */
  const ask = useCallback(
    (text: string, spoken: boolean, confidence = 1) => {
      const clean = text.trim();
      if (!clean) return;
      setProblem(null);
      setHeard(clean);
      setInput("");
      if (canSpeak) window.speechSynthesis.cancel();
      const fixed = correctTranscript(clean, lex);
      if (spoken && needsCheck({ confidence, corrections: fixed.corrections.length, text: fixed.text })) {
        checkText.current = clean;
        setTurn(null);
        setPhase("check");
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => answer(clean), 2000);
        return;
      }
      answer(clean);
    },
    [answer, canSpeak, lex],
  );

  const settleCheck = (how: "sent" | "edited" | "dropped") => {
    window.clearTimeout(timer.current);
    if (how === "sent") return answer(checkText.current);
    setPhase("idle");
    if (how === "edited") {
      setInput(checkText.current);
      inputRef.current?.focus();
    }
    setHeard("");
  };

  const toggle = () => {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    if (!Recognition) return;
    if (canSpeak) window.speechSynthesis.cancel();
    window.clearTimeout(timer.current);
    const r = new Recognition();
    r.lang = "ro-RO";
    r.interimResults = true;
    let final = "";
    let conf = 0.8;
    r.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i]!;
        text += res[0]?.transcript ?? "";
        if (res.isFinal) conf = res[0]?.confidence || conf;
      }
      final = text;
      setHeard(text);
    };
    r.onerror = () => {
      setProblem(t({ en: "I couldn't hear anything. Try again, or type below.", ro: "Nu am auzit nimic. Încearcă din nou sau scrie mai jos." }));
      setPhase("error");
    };
    r.onend = () => {
      recRef.current = null;
      if (final.trim()) ask(final, true, conf);
      else setPhase((p) => (p === "listening" ? "idle" : p));
    };
    recRef.current = r;
    setHeard("");
    setTurn(null);
    setPhase("listening");
    r.start();
  };

  // Space talks, Esc stops talking (outside the text field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(el.tagName))) return;
      if (e.key === " " && canListen) {
        e.preventDefault();
        toggle();
      } else if (e.key === "Escape" && speaking) {
        window.speechSynthesis.cancel();
        setPhase("answered");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    ask(input, false);
  };

  const ringState: RingState = phase === "check" || phase === "answered" ? "idle" : phase;
  const status =
    phase === "check"
      ? t({ en: "Did I hear that right? Sending in 2 seconds.", ro: "Am înțeles bine? Trimit în 2 secunde." })
      : problem && !listening
        ? problem
        : listening
          ? t({ en: "Listening…", ro: "Te ascult…" })
          : speaking
            ? t({ en: "Speaking… Esc to stop me.", ro: "Vorbesc… Esc ca să mă oprești." })
            : phase === "thinking"
              ? t({ en: "Thinking…", ro: "Mă gândesc…" })
              : popupOpen
                ? t({ en: "Something is waiting for your confirmation.", ro: "Ceva așteaptă confirmarea ta." })
                : canListen
                  ? t({ en: "Tap the circle or press Space and speak.", ro: "Atinge cercul sau apasă Space și vorbește." })
                  : t({ en: "Type below what you need.", ro: "Scrie mai jos ce ai nevoie." });

  return (
    <div className="relative isolate min-h-dvh bg-[var(--color-night-950)]">
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 opacity-[0.045]" style={{ backgroundImage: GRAIN }} />
      <div className="flex min-h-dvh flex-col text-[var(--color-night-text)]">
        <header className="flex h-16 shrink-0 items-center gap-2 px-4 md:px-6">
          <a href={href.dashboard} aria-label={t({ en: "Back to Today", ro: "Înapoi la Azi" })} title={t({ en: "Back to Today", ro: "Înapoi la Azi" })} className={cn(darkButton, "w-11 px-0")}>
            <ArrowLeft className="size-5" aria-hidden />
          </a>
          <a href={href.dashboard} className="mr-auto flex min-w-0 items-center gap-2 rounded-[var(--radius-md)] focus-visible:outline-[var(--color-night-accent)]">
            <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-md)] bg-[var(--color-brand-500)] font-mono text-sm font-semibold text-white">AV</span>
            <span className="truncate text-[15px] font-semibold tracking-tight">Agent Vali</span>
          </a>
          <span className="hidden rounded-[var(--radius-pill)] border border-[var(--color-night-800)] px-2.5 py-1 text-xs text-[var(--color-night-muted)] sm:inline">
            {t({ en: "Demo with made-up data", ro: "Demo cu date inventate" })}
          </span>
          <LangToggle />
        </header>

        <KpiStrip onAsk={(p) => ask(p, false)} disabled={busy} dimmed={listening} />

        <main className="flex min-h-min flex-1 flex-col items-center px-4">
          <div className="relative min-h-[260px] w-full max-w-3xl flex-1">
            <Ring state={ringState} getLevels={getLevels} interaction={canListen ? touch : "none"} className="absolute inset-0 size-full" />
            {canListen && (
              <button
                type="button"
                onClick={toggle}
                onPointerEnter={() => setTouch("hover")}
                onPointerLeave={() => setTouch("none")}
                onPointerDown={() => setTouch("press")}
                onPointerUp={(e) => setTouch(e.pointerType === "mouse" ? "hover" : "none")}
                onPointerCancel={() => setTouch("none")}
                onFocus={() => setTouch("hover")}
                onBlur={() => setTouch("none")}
                aria-pressed={listening}
                aria-label={listening ? t({ en: "Stop listening", ro: "Oprește ascultarea" }) : t({ en: "Speak", ro: "Vorbește" })}
                className="absolute top-1/2 left-1/2 aspect-square h-[62%] max-h-[90vw] -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-night-accent)]"
              />
            )}
          </div>

          <div className="mt-1 text-center">
            <p role="status" className={cn("min-h-6 text-sm", phase === "error" ? "text-[var(--color-night-text)]" : "text-[var(--color-night-muted)]")}>
              {phase === "error" && <AlertCircle className="mr-1.5 inline size-4 align-[-3px] text-[var(--color-night-accent)]" aria-hidden />}
              {status}
            </p>
          </div>

          {heard && (
            <p title={heard} className={cn("mt-2 line-clamp-2 w-full max-w-2xl text-center text-[15px]", listening || phase === "check" ? "text-[var(--color-night-accent)]" : "text-[var(--color-night-muted)]")}>
              „{heard}”
            </p>
          )}

          {phase === "check" && (
            <div className="mt-3 flex flex-wrap justify-center gap-2" role="group" aria-label={t({ en: "Check the text", ro: "Verifică textul" })}>
              <button type="button" onClick={() => settleCheck("sent")} className={cn(darkButton, "border-transparent bg-[var(--color-brand-500)] text-white hover:bg-[var(--color-brand-600)]")}>
                <ArrowUp className="size-4" aria-hidden />
                {t({ en: "Send", ro: "Trimite" })}
              </button>
              <button type="button" onClick={() => settleCheck("edited")} className={darkButton}>
                {t({ en: "Correct", ro: "Corectează" })}
              </button>
              <button type="button" onClick={() => settleCheck("dropped")} className={darkButton}>
                {t({ en: "Drop", ro: "Renunță" })}
              </button>
            </div>
          )}

          {turn && phase !== "check" && <Answer turn={turn} onRepeat={() => speak(turn.said)} canRepeat={canSpeak && voiceOn && !busy} />}
        </main>

        <div className="sticky bottom-0 shrink-0 border-t border-[var(--color-night-800)] bg-[var(--color-night-900)] px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-2">
            {!listening && (
              <ul className="flex flex-wrap justify-center gap-2" aria-label={t({ en: "Suggestions (as if heard by the microphone)", ro: "Sugestii (ca și cum le-ar fi auzit microfonul)" })}>
                {VOICE_SAMPLES.map((s) => (
                  <li key={s}>
                    <button
                      type="button"
                      onClick={() => ask(s, true, 0.82)}
                      disabled={busy}
                      className="cursor-pointer rounded-[var(--radius-pill)] border border-[var(--color-night-line)] px-3 py-1.5 text-sm text-[var(--color-night-text)] transition-colors hover:bg-[var(--color-night-800)] focus-visible:outline-[var(--color-night-accent)] disabled:opacity-50"
                    >
                      „{s}”
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {popupOpen && (
              <div className="flex max-w-full min-w-0 items-center gap-2 self-start rounded-[var(--radius-pill)] border border-[var(--color-night-accent)]/60 bg-[var(--color-night-900)] py-1.5 pr-3 pl-3 text-sm">
                <Target className="size-4 shrink-0 text-[var(--color-night-accent)]" aria-hidden />
                <span className="min-w-0 truncate">
                  <span className="text-[var(--color-night-muted)]">{t({ en: "Waiting for “yes, Vali”: ", ro: "Așteaptă „da, Vali”: " })}</span>
                  {POPUP}
                </span>
              </div>
            )}

            <form onSubmit={submit} className="flex items-center gap-2">
              {canListen && (
                <button
                  type="button"
                  onClick={toggle}
                  aria-pressed={listening}
                  aria-label={listening ? t({ en: "Stop listening", ro: "Oprește ascultarea" }) : t({ en: "Speak", ro: "Vorbește" })}
                  className={cn(darkButton, "w-11 px-0", listening && "border-[var(--color-night-accent)] bg-[var(--color-night-800)] text-[var(--color-night-accent)]")}
                >
                  {listening ? <MicOff className="size-5" aria-hidden /> : <Mic className="size-5" aria-hidden />}
                </button>
              )}
              <label className="min-w-0 flex-1">
                <span className="sr-only">{t({ en: "Message", ro: "Mesaj" })}</span>
                <input
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  maxLength={4000}
                  placeholder={popupOpen ? t({ en: "Type instead of speaking, e.g. “da, Vali”…", ro: "Scrie în loc să vorbești, de ex. „da, Vali”…" }) : t({ en: "Type instead of speaking…", ro: "Scrie în loc să vorbești…" })}
                  className="h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-night-line)] bg-[var(--color-night-950)] px-3 text-[15px] text-[var(--color-night-text)] placeholder:text-[var(--color-night-muted)] focus:border-[var(--color-night-accent)] focus:outline-none"
                />
              </label>
              {speaking ? (
                <button
                  type="button"
                  onClick={() => {
                    window.speechSynthesis.cancel();
                    setPhase("answered");
                  }}
                  aria-label={t({ en: "Stop the answer", ro: "Oprește răspunsul" })}
                  className={cn(darkButton, "w-11 px-0")}
                >
                  <Square className="size-4" aria-hidden />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  aria-label={t({ en: "Send", ro: "Trimite" })}
                  className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-brand-500)] text-white transition-colors hover:bg-[var(--color-brand-600)] focus-visible:outline-[var(--color-night-accent)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ArrowUp className="size-5" aria-hidden />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (voiceOn && canSpeak) window.speechSynthesis.cancel();
                  setVoiceOn(!voiceOn);
                }}
                disabled={!canSpeak}
                aria-pressed={voiceOn && canSpeak}
                aria-label={voiceOn ? t({ en: "Answers read aloud: on", ro: "Răspunsuri citite cu voce: pornit" }) : t({ en: "Answers read aloud: off", ro: "Răspunsuri citite cu voce: oprit" })}
                className={cn(darkButton, "w-11 px-0")}
              >
                {voiceOn && canSpeak ? <Volume2 className="size-5" aria-hidden /> : <VolumeX className="size-5" aria-hidden />}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The answer under the ring: the corrected text, what Vali replies and how the voice reads it. */
function Answer({ turn, onRepeat, canRepeat }: { turn: Turn; onRepeat: () => void; canRepeat: boolean }) {
  const { t } = useI18n();
  return (
    <section aria-label={t({ en: "Answer", ro: "Răspuns" })} className="mt-4 mb-6 w-full max-w-2xl rounded-[var(--radius-lg)] border border-[var(--color-night-800)] bg-[var(--color-night-900)] p-4 text-sm">
      <p className="text-[15px] leading-relaxed text-[var(--color-night-text)]">{turn.reply}</p>
      {canRepeat && (
        <button type="button" onClick={onRepeat} className={cn(darkButton, "mt-3 h-9")}>
          <RotateCcw className="size-4" aria-hidden />
          {t({ en: "Repeat", ro: "Repetă" })}
        </button>
      )}
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-[var(--color-night-800)] pt-3 text-xs">
        <dt className="text-[var(--color-night-muted)]">{t({ en: "Corrected", ro: "Corectat" })}</dt>
        <dd className="text-[var(--color-night-text)]">
          {turn.fixed}
          {turn.corrections.length > 0 && (
            <span className="mt-1 flex flex-wrap gap-1.5">
              {turn.corrections.map((c) => (
                <span key={c.heard} className="rounded-[var(--radius-pill)] border border-[var(--color-night-line)] px-2 py-0.5">
                  „{c.heard}” → <b className="text-[var(--color-night-accent)]">{c.to}</b> <span className="text-[var(--color-night-muted)]">({c.kind})</span>
                </span>
              ))}
            </span>
          )}
        </dd>
        <dt className="text-[var(--color-night-muted)]">{t({ en: "Popup answer", ro: "Răspuns la fereastră" })}</dt>
        <dd className="font-mono text-[var(--color-night-text)]">{turn.kind}</dd>
        <dt className="text-[var(--color-night-muted)]">{t({ en: "Read aloud as", ro: "Citit cu voce ca" })}</dt>
        <dd className="text-[var(--color-night-text)]">
          {turn.said}
          <span className="block text-[var(--color-night-muted)]">
            {chunkForSpeech(turn.said).length} {t({ en: "chunk(s)", ro: "bucăți" })} · {wordCount(turn.said)} {t({ en: "words", ro: "cuvinte" })} · {t({ en: "give up after", ro: "renunță după" })}{" "}
            {Math.round(utteranceDeadlineMs(turn.said) / 100) / 10} s
          </span>
        </dd>
      </dl>
      <p className="mt-3 font-mono text-[11px] text-[var(--color-night-muted)]">voice_lexicon.ts · voice_answer.ts · voice_say.ts · voice_turn.ts</p>
    </section>
  );
}
