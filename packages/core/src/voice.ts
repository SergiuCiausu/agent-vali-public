/**
 * Pure parts of the voice-first home page (docs/voice-plan.md): the ring's
 * shape, level smoothing, frequency bands, and turning a streamed answer into
 * sentences to read aloud. No DOM here, so it's unit-tested.
 */

export type Levels = { level: number; low: number; mid: number; high: number };
export const SILENT: Levels = { level: 0, low: 0, mid: 0, high: 0 };

export type RingState = "idle" | "listening" | "thinking" | "speaking" | "error";

// ── ring shape ─────────────────────────────────────────────────────────────

/** Deterministic pseudo-random in [0, 1) from an integer seed (mulberry32 step). */
export function seeded(seed: number): number {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Harmonics: whole numbers, so every loop closes on itself. Low = wide bulges, high = fine ripple. */
const HARMONICS: Array<{ k: number; band: "low" | "mid" | "high"; speed: number }> = [
  { k: 2, band: "low", speed: 0.21 },
  { k: 3, band: "low", speed: -0.17 },
  { k: 4, band: "mid", speed: 0.33 },
  { k: 5, band: "mid", speed: -0.29 },
  { k: 7, band: "high", speed: 0.47 },
  { k: 9, band: "high", speed: -0.41 },
  { k: 12, band: "high", speed: 0.58 },
];

/** What each state looks like on its own, before any audio. Blended, never switched. */
export type Motion = {
  /** Wave amplitude with no sound. */
  base: number;
  /** Speed of the drifting waves. */
  drift: number;
  /** Overall brightness, 0–1. */
  dim: number;
  /** Strength of the comet running around the ring (thinking). */
  comet: number;
  /** Turns per second of the whole ring. */
  spin: number;
};

export const STATE_MOTION: Record<RingState, Motion> = {
  idle: { base: 0.018, drift: 1, dim: 1, comet: 0, spin: 0 },
  listening: { base: 0.025, drift: 1.3, dim: 1, comet: 0, spin: 0 },
  thinking: { base: 0.03, drift: 2.2, dim: 0.55, comet: 1, spin: 0.055 },
  speaking: { base: 0.025, drift: 1.4, dim: 1, comet: 0, spin: 0 },
  error: { base: 0.006, drift: 0.3, dim: 0.35, comet: 0, spin: 0 },
};

/** How long a state change takes to settle (time constant, ms). */
export const BLEND_MS = 400;

/**
 * The ring between frames. Wave phases accumulate (speed × dt), so a new
 * state changes how fast they move from now on instead of jumping them;
 * the look (Motion) blends toward the new state over BLEND_MS.
 */
export type RingSim = {
  time: number;
  phases: number[];
  motion: Motion;
  /** Accumulated ring rotation and comet angle, radians. */
  spin: number;
  cometAngle: number;
  /** Hover / press swell, blended: +0.03 hover, -0.04 press. */
  lift: number;
};

export function createRingSim(state: RingState = "idle"): RingSim {
  return {
    time: 0,
    phases: HARMONICS.map((_, i) => seeded(i) * Math.PI * 2),
    motion: { ...STATE_MOTION[state] },
    spin: 0,
    cometAngle: -Math.PI / 2,
    lift: 0,
  };
}

export type Interaction = "none" | "hover" | "press";
const LIFT: Record<Interaction, number> = { none: 0, hover: 0.03, press: -0.04 };

/** One frame: blend toward the state, move the waves. Mutates and returns sim. dt in ms. */
export function advanceRing(sim: RingSim, dtMs: number, state: RingState, interaction: Interaction = "none"): RingSim {
  const dt = Math.max(0, Math.min(100, dtMs));
  const k = 1 - Math.exp(-dt / BLEND_MS);
  const target = STATE_MOTION[state];
  const m = sim.motion;
  m.base += (target.base - m.base) * k;
  m.drift += (target.drift - m.drift) * k;
  m.dim += (target.dim - m.dim) * k;
  m.comet += (target.comet - m.comet) * k;
  m.spin += (target.spin - m.spin) * k;
  const seconds = dt / 1000;
  sim.time += seconds;
  for (let i = 0; i < HARMONICS.length; i++) sim.phases[i]! += HARMONICS[i]!.speed * m.drift * seconds;
  sim.spin += m.spin * Math.PI * 2 * seconds;
  sim.cometAngle += 2.4 * seconds;
  sim.lift += (LIFT[interaction] - sim.lift) * (1 - Math.exp(-dt / 120));
  return sim;
}

/**
 * Radius multiplier (around 1) of one loop at angle `theta`. Loops share the
 * harmonics but each has its own small phase offset, so they nearly overlap
 * and fan apart where the wave is strong.
 */
export function ringRadius(theta: number, loop: number, loops: number, levels: Levels, sim: RingSim): number {
  const spread = loops > 1 ? loop / (loops - 1) - 0.5 : 0; // -0.5 … 0.5
  const base = sim.motion.base;
  let r = 0;
  for (let i = 0; i < HARMONICS.length; i++) {
    const h = HARMONICS[i]!;
    const audio = h.band === "low" ? levels.low : h.band === "mid" ? levels.mid : levels.high;
    const amp = (base + audio * (h.band === "low" ? 0.09 : h.band === "mid" ? 0.06 : 0.035)) / Math.sqrt(h.k);
    const phase = sim.phases[i]! + spread * (0.9 + 0.25 * h.k) * (0.8 + levels.level);
    r += amp * Math.sin(h.k * theta + phase);
  }
  // The whole ring breathes slightly, swells with the overall level, and with hover.
  const breathe = 0.012 * Math.sin(sim.time * 0.9) + 0.05 * levels.level;
  return 1 + breathe + sim.lift + r + spread * 0.04;
}

/**
 * Fake depth of a loop at angle `theta`, 0 (behind) … 1 (in front): the band
 * reads as a twisted ribbon when the back half of each twist is dimmer and
 * thinner. Follows the two widest waves, so the twists sit where loops cross.
 */
export function fibreDepth(theta: number, loop: number, loops: number, sim: RingSim): number {
  const spread = loops > 1 ? loop / (loops - 1) - 0.5 : 0;
  const twist = Math.sin(2 * theta + sim.phases[0]! + spread * 2.4) * 0.6 + Math.sin(3 * theta + sim.phases[1]! - spread * 1.8) * 0.4;
  return 0.5 + 0.5 * twist;
}

/** Thickness factor of a loop, fixed per loop (0.65–1.35), so the texture is not uniform. */
export function fibreWidth(loop: number): number {
  return 0.65 + 0.7 * seeded(loop + 101);
}

/** Colour heat 0–1 of a loop: amber in the middle of the bundle, hotter (toward yellow-white) with the voice. */
export function fibreHeat(loop: number, loops: number, level: number): number {
  const centre = loops > 1 ? 1 - Math.abs(loop / (loops - 1) - 0.5) * 2 : 1;
  return Math.min(1, centre * 0.75 + level * 0.45);
}

// ── sparks (listening) ─────────────────────────────────────────────────────

/** A spark leaving the ring: position relative to the centre, in ring radii. */
export type Spark = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number };

export const MAX_SPARKS = 90;

/**
 * Sparks for one frame: a burst when the voice jumps (a loud syllable), from
 * the given angles (where the ring bulges most). `seed` keeps it testable.
 */
export function emitSparks(sparks: Spark[], rise: number, angles: number[], radius: number, seed: number): Spark[] {
  if (rise < 0.08 || angles.length === 0) return sparks;
  const count = Math.max(0, Math.min(MAX_SPARKS - sparks.length, Math.round(rise * 22)));
  for (let n = 0; n < count; n++) {
    const a = angles[n % angles.length]! + (seeded(seed + n * 3) - 0.5) * 0.35;
    const speed = 0.12 + 0.3 * seeded(seed + n * 3 + 1);
    const tangent = (seeded(seed + n * 3 + 2) - 0.5) * 0.15;
    sparks.push({
      x: Math.cos(a) * radius,
      y: Math.sin(a) * radius,
      vx: Math.cos(a) * speed - Math.sin(a) * tangent,
      vy: Math.sin(a) * speed + Math.cos(a) * tangent,
      age: 0,
      life: 0.6 + 0.6 * seeded(seed + n * 7),
      size: 0.6 + seeded(seed + n * 5),
    });
  }
  return sparks;
}

/** Moves sparks, slows them, drops the dead ones. dt in ms. Returns the survivors (same array). */
export function stepSparks(sparks: Spark[], dtMs: number): Spark[] {
  const dt = Math.max(0, dtMs) / 1000;
  const drag = Math.exp(-dt * 2.2);
  let w = 0;
  for (const s of sparks) {
    s.age += dt;
    if (s.age >= s.life) continue;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vx *= drag;
    s.vy *= drag;
    sparks[w++] = s;
  }
  sparks.length = w;
  return sparks;
}

// ── ripples (speaking) and error flicker ───────────────────────────────────

export const RIPPLE_LIFE = 1.1;

/** Radius (in ring radii) and opacity 0–1 of a ripple spreading out on a spoken word, at its age in seconds. */
export function rippleAt(age: number): { radius: number; alpha: number } {
  const t = Math.min(1, Math.max(0, age / RIPPLE_LIFE));
  return { radius: 1.04 + 0.5 * (1 - (1 - t) ** 2), alpha: (1 - t) ** 1.6 };
}

/** Brightness in the first moments of an error: one short flicker, then steady. */
export function errorFlicker(msSinceError: number): number {
  if (msSinceError < 0 || msSinceError > 260) return 1;
  return 0.45 + 0.55 * Math.abs(Math.cos((msSinceError / 260) * Math.PI * 3));
}

// ── levels ────────────────────────────────────────────────────────────────

/**
 * One smoothing step: fast attack (the ring jumps with a syllable), slow
 * release (it settles instead of flickering). dt in ms.
 */
export function smooth(prev: number, target: number, dtMs: number, attackMs = 60, releaseMs = 300): number {
  const tau = target > prev ? attackMs : releaseMs;
  const k = 1 - Math.exp(-Math.max(0, dtMs) / tau);
  return prev + (target - prev) * k;
}

export function smoothLevels(prev: Levels, target: Levels, dtMs: number): Levels {
  return {
    level: smooth(prev.level, target.level, dtMs),
    low: smooth(prev.low, target.low, dtMs),
    mid: smooth(prev.mid, target.mid, dtMs),
    high: smooth(prev.high, target.high, dtMs),
  };
}

function bandAverage(bins: ArrayLike<number>, hzPerBin: number, from: number, to: number): number {
  const a = Math.max(0, Math.floor(from / hzPerBin));
  const b = Math.min(bins.length - 1, Math.ceil(to / hzPerBin));
  if (b < a) return 0;
  let sum = 0;
  for (let i = a; i <= b; i++) sum += bins[i]!;
  return sum / (b - a + 1) / 255;
}

/** Speech bands from an AnalyserNode's byte frequency data, each 0–1, with the noise floor removed. */
export function bandLevels(bins: ArrayLike<number>, sampleRate: number, floor = 0.12): Levels {
  const hzPerBin = sampleRate / 2 / bins.length;
  const lift = (v: number) => Math.min(1, Math.max(0, (v - floor) / (1 - floor)) * 1.6);
  const low = lift(bandAverage(bins, hzPerBin, 80, 300));
  const mid = lift(bandAverage(bins, hzPerBin, 300, 2000));
  const high = lift(bandAverage(bins, hzPerBin, 2000, 6000));
  return { level: Math.min(1, low * 0.35 + mid * 0.45 + high * 0.2), low, mid, high };
}

/**
 * A speaking envelope without audio (browser speech can't be analysed): a
 * pulse at each word boundary, decaying over ~220 ms, with a gentle floor
 * while speaking.
 */
export function speechEnvelope(msSinceWord: number, wordLength: number): Levels {
  const pulse = Math.exp(-Math.max(0, msSinceWord) / 220) * Math.min(1, 0.45 + wordLength * 0.06);
  const level = 0.18 + 0.6 * pulse;
  return { level, low: 0.15 + 0.5 * pulse, mid: 0.2 + 0.7 * pulse, high: 0.1 + 0.4 * pulse };
}

// ── reading the answer aloud ───────────────────────────────────────────────

/** Abbreviations whose dot doesn't end a sentence. */
const ABBREVIATIONS = new Set(["nr", "str", "ex", "dl", "dna", "dra", "etc", "buc", "tel", "art", "pag", "aprox", "cca", "sc", "srl", "sa", "ing", "dvs"]);

/**
 * Splits streamed text into whole sentences ready to read, keeping the
 * unfinished tail for the next chunk. A sentence ends at . ! ? … or a line
 * break, followed by a space or the end of what's final. Numbers like
 * "1.200,50" and abbreviations like "nr." don't end one.
 */
export function splitSentences(buffer: string, final = false): { sentences: string[]; rest: string } {
  const sentences: string[] = [];
  let start = 0;
  for (let i = 0; i < buffer.length; i++) {
    const c = buffer[i]!;
    const next = buffer[i + 1];
    let end = false;
    if (c === "\n") end = true;
    else if (c === "!" || c === "?" || c === "…") end = next === undefined ? final : /\s/.test(next);
    else if (c === ".") {
      const atEnd = next === undefined;
      if ((atEnd && final) || (!atEnd && /\s/.test(next))) {
        const word = /([\p{L}]+)$/u.exec(buffer.slice(start, i))?.[1]?.toLowerCase();
        end = !(word && ABBREVIATIONS.has(word));
      }
    }
    if (end) {
      const s = buffer.slice(start, i + 1).trim();
      if (s) sentences.push(s);
      start = i + 1;
    }
  }
  const rest = buffer.slice(start);
  if (final && rest.trim()) {
    sentences.push(rest.trim());
    return { sentences, rest: "" };
  }
  return { sentences, rest };
}

/**
 * Text as it should sound: no markdown, links or record ids, bullets read as
 * pauses. Returns "" when nothing is left worth saying.
 */
export function speakable(text: string): string {
  const out = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\b[a-z0-9]{20,}\b/g, " ") // Convex / CRM ids
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(^|\s)[*_](\S[^*_]*?)[*_](?=\s|$|[.,!?])/g, "$1$2")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "")
    .replace(/[|>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /[\p{L}\p{N}]/u.test(out) ? out : "";
}
