/**
 * One voice turn (docs/voice-plan.md, improvements of 14 Dec 2026): when the
 * user has finished talking, which browser voice reads best, and what a turn
 * reports for measuring. Pure; the browser side is apps/web/src/lib/voice.
 */

// ── end of speech ──────────────────────────────────────────────────────────

/**
 * Chrome's own end-of-speech cuts at the first short pause. Recognition now
 * runs continuously and the turn ends here instead: after `silenceMs` with
 * neither voice on the mic nor new words from recognition, once something
 * was heard.
 */
export type EndpointConfig = {
  /** Quiet this long after speech ends the turn. */
  silenceMs: number;
  /** A turn never runs longer. */
  maxMs: number;
  /** Nothing heard this long from the start: give up ("nu am auzit"). */
  noSpeechMs: number;
  /** Lowest level that counts as voice, above the measured room noise. */
  minVoiceLevel: number;
};

export const ENDPOINT_DEFAULTS: EndpointConfig = { silenceMs: 1600, maxMs: 60_000, noSpeechMs: 8_000, minVoiceLevel: 0.12 };

export type Endpointer = {
  startedAt: number;
  /** Last time the mic had voice or recognition sent words. */
  lastActivityAt: number | null;
  /** Room noise: follows the level down fast, up slowly. */
  noise: number;
  heardText: boolean;
};

export type EndpointDecision = "listening" | "silence" | "max" | "no-speech";

export function createEndpointer(now: number): Endpointer {
  return { startedAt: now, lastActivityAt: null, noise: 0.05, heardText: false };
}

/** The level that counts as voice for this room. */
export function voiceThreshold(e: Endpointer, cfg: EndpointConfig = ENDPOINT_DEFAULTS): number {
  return Math.max(cfg.minVoiceLevel, e.noise * 2 + 0.05);
}

/** One mic reading (level 0–1). */
export function hearLevel(e: Endpointer, level: number, now: number, cfg: EndpointConfig = ENDPOINT_DEFAULTS): Endpointer {
  const voiced = level >= voiceThreshold(e, cfg);
  // Noise floor: drops to a quieter reading at once and rises 1% a reading toward a louder one.
  // A steady sound (a fan) is absorbed in a few seconds; speech has gaps between words that pull it back down.
  const noise = level < e.noise ? level : e.noise + (level - e.noise) * 0.01;
  return { ...e, noise: Math.min(0.4, noise), lastActivityAt: voiced ? now : e.lastActivityAt };
}

/** Recognition sent words (partial or final): the user is still talking. */
export function hearText(e: Endpointer, now: number): Endpointer {
  return { ...e, heardText: true, lastActivityAt: now };
}

export function endpointDecision(e: Endpointer, now: number, cfg: EndpointConfig = ENDPOINT_DEFAULTS): EndpointDecision {
  if (now - e.startedAt >= cfg.maxMs) return "max";
  if (!e.heardText) return now - e.startedAt >= cfg.noSpeechMs && (e.lastActivityAt === null || now - e.lastActivityAt >= cfg.silenceMs) ? "no-speech" : "listening";
  return e.lastActivityAt !== null && now - e.lastActivityAt >= cfg.silenceMs ? "silence" : "listening";
}

// ── which voice reads ──────────────────────────────────────────────────────

export type VoiceInfo = { name: string; lang: string; localService: boolean };

/**
 * How good a browser voice sounds for Romanian, higher is better. Edge's
 * "Natural" (online) voices first, then Google's, then any other online
 * voice, then the local system voices (robotic, but they report word
 * boundaries). Non-Romanian voices: -1.
 */
export function voiceScore(v: VoiceInfo): number {
  if (!v.lang.toLowerCase().replace("_", "-").startsWith("ro")) return -1;
  const name = v.name.toLowerCase();
  if (name.includes("natural")) return 40;
  if (name.includes("google")) return 30;
  if (!v.localService) return 20;
  return 10;
}

/** Romanian voices, best first; equal scores keep the browser's order. */
export function rankVoices<T extends VoiceInfo>(voices: T[]): T[] {
  return voices
    .map((v, i) => ({ v, i, s: voiceScore(v) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.v);
}

export const RATE_MIN = 0.8;
export const RATE_MAX = 1.4;
export const RATE_DEFAULT = 1.05;
export const clampRate = (r: number) => (Number.isFinite(r) ? Math.min(RATE_MAX, Math.max(RATE_MIN, Math.round(r * 20) / 20)) : RATE_DEFAULT);

/**
 * How long an utterance may take before the browser is assumed stuck (no
 * end event): about 12 characters a second at rate 1, doubled, plus 4 s.
 */
export function utteranceDeadlineMs(text: string, rate = 1): number {
  return Math.round((text.length / (12 * clampRate(rate))) * 2000 + 4000);
}

// ── measuring ──────────────────────────────────────────────────────────────

/** What one voice turn reports. Numbers and labels only: never audio or text. */
export type TurnMetrics = {
  /** From pressing talk to the final transcript. */
  listenMs: number;
  ended: "silence" | "max" | "manual" | "no-speech" | "error";
  error: string | null;
  words: number;
  alternatives: number;
  /** Which of Chrome's alternatives was used (0 = Chrome's first). */
  picked: number;
  /** Chrome's confidence for the used transcript; 0 = not reported. */
  confidence: number;
  corrections: number;
  /** Shown for 2 s before sending. */
  checked: boolean;
  /** After the check: sent as is, corrected by hand, or dropped. Null when not checked. */
  checkOutcome: "sent" | "edited" | "dropped" | null;
};

export type SpeakMetrics = {
  /** From sending the question to the first word spoken; null when nothing was read. */
  firstAudioMs: number | null;
  sentences: number;
  /** Cut off by the user (talk, Esc, pause). */
  interrupted: boolean;
  /** Utterances the watchdog had to unstick. */
  stuck: number;
  voiceScore: number;
};

export const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
