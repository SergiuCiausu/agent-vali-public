/**
 * Listening without end (docs/voice-control-plan.md): one phrase after
 * another, from the browser's recognition, which stops by itself often. It is
 * paused while the app talks, so it never answers itself. No browser types:
 * apps/web/src/lib/voice/always-on.ts gives it the real ones, the tests fake ones.
 */
export type LoopResult = { isFinal: boolean; text: string; confidence: number };
export type LoopRecognition = { start(): void; abort(): void };
/** Makes one recognition session; what it hears comes back through `on`. */
export type LoopOpen = (on: { results(all: LoopResult[]): void; error(code: string): void; end(): void }) => LoopRecognition;
export type Phrase = { text: string; startedAt: number; /** 0 = the browser didn't say. */ confidence: number };
export type LoopHandlers = { phrase(p: Phrase): void; partial?(text: string): void; stopped(code: string): void };

/** Quiet for this long after the last words: the phrase is over ("da… dar schimbă prețul" is one phrase). */
export const SETTLE_MS = 800;
/** After the app stops talking, or the browser ended a session, before listening again. */
export const RESUME_MS = 300;
export const FAILURES_MAX = 5;
/** A session that lived this long was fine, however it ended. */
const HEALTHY_MS = 3_000;
/** The browser won't allow it: trying again doesn't help. */
const FATAL = new Set(["not-allowed", "service-not-allowed", "language-not-supported", "audio-capture"]);

const restartDelay = (failures: number): number => (failures === 0 ? RESUME_MS : Math.min(8_000, 500 * 2 ** (failures - 1)));
type Timer = ReturnType<typeof setTimeout>;

export class VoiceLoop {
  private session: LoopRecognition | null = null;
  private readonly holds = new Set<string>();
  private on = false;
  private failures = 0;
  private openedAt = 0;
  private failed = false;
  private restart: Timer | undefined;
  private settle: Timer | undefined;
  private startedAt: number | null = null;
  private results: LoopResult[] = [];
  /** Results of this session already handed on. */
  private used = 0;
  /** Finished words of a session that ended mid-phrase. */
  private kept: LoopResult[] = [];

  constructor(
    private readonly open: LoopOpen,
    private readonly handlers: LoopHandlers,
  ) {}

  start(): void {
    if (this.on) return;
    this.on = true;
    this.failures = 0;
    this.begin();
  }

  stop(): void {
    this.on = false;
    this.drop();
  }

  /** Pauses for a reason (talking, hidden tab, push-to-talk); what was half heard is dropped. */
  hold(why: string, held: boolean): void {
    if (held === this.holds.has(why)) return;
    if (held) {
      this.holds.add(why);
      this.drop();
    } else {
      this.holds.delete(why);
      if (this.on && !this.holds.size) this.later(RESUME_MS);
    }
  }

  private drop(): void {
    clearTimeout(this.restart);
    clearTimeout(this.settle);
    this.results = [];
    this.used = 0;
    this.kept = [];
    this.startedAt = null;
    const s = this.session;
    this.session = null;
    s?.abort();
  }

  private later(ms: number): void {
    clearTimeout(this.restart);
    this.restart = setTimeout(() => this.begin(), ms);
  }

  private begin(): void {
    if (!this.on || this.holds.size || this.session) return;
    this.openedAt = Date.now();
    this.failed = false;
    this.results = [];
    this.used = 0;
    // What a dropped session still sends is ignored.
    const current = () => this.session === mine;
    const mine: LoopRecognition = this.open({
      results: (all) => {
        if (!current()) return;
        this.failures = 0;
        this.results = all;
        this.hear();
      },
      error: (code) => {
        if (!current() || code === "no-speech" || code === "aborted") return;
        if (FATAL.has(code)) return this.giveUp(code);
        this.failed = true;
      },
      end: () => {
        if (current()) this.ended();
      },
    });
    this.session = mine;
    try {
      mine.start();
    } catch {
      this.session = null;
      this.retry(true);
    }
  }

  private ended(): void {
    this.session = null;
    this.kept.push(...this.results.slice(this.used).filter((r) => r.isFinal));
    const heard = this.results.length > 0;
    this.results = [];
    this.used = 0;
    // Only a guess was left: nothing finished to wait for.
    if (!this.kept.length) this.startedAt = null;
    this.retry(this.failed || (!heard && Date.now() - this.openedAt < HEALTHY_MS));
  }

  private retry(failed: boolean): void {
    this.failures = failed ? this.failures + 1 : 0;
    if (this.failures >= FAILURES_MAX) this.giveUp("restarts");
    else this.later(restartDelay(this.failures));
  }

  private giveUp(code: string): void {
    this.stop();
    this.handlers.stopped(code);
  }

  private pending = (): LoopResult[] => [...this.kept, ...this.results.slice(this.used)];

  private hear(): void {
    const text = join(this.pending());
    if (!text) return;
    this.startedAt ??= Date.now();
    this.handlers.partial?.(text);
    clearTimeout(this.settle);
    this.settle = setTimeout(() => this.finish(), SETTLE_MS);
  }

  private finish(): void {
    const all = this.pending();
    // Still guessing: only finished words count. Its final result starts the wait again.
    if (!all.length || all.some((r) => !r.isFinal)) return;
    const phrase = { text: join(all), startedAt: this.startedAt ?? Date.now(), confidence: lowest(all) };
    this.used = this.results.length;
    this.kept = [];
    this.startedAt = null;
    this.handlers.phrase(phrase);
  }
}

const join = (rs: LoopResult[]) => rs.map((r) => r.text).join(" ").replace(/\s+/g, " ").trim();
const lowest = (rs: LoopResult[]) => rs.reduce((m, r) => (r.confidence > 0 && (m === 0 || r.confidence < m) ? r.confidence : m), 0);
