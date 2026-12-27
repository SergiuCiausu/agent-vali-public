import { describe, expect, it } from "vitest";
import {
  advanceRing,
  bandLevels,
  createRingSim,
  emitSparks,
  errorFlicker,
  fibreDepth,
  fibreHeat,
  fibreWidth,
  MAX_SPARKS,
  rippleAt,
  ringRadius,
  SILENT,
  smooth,
  speakable,
  speechEnvelope,
  splitSentences,
  stepSparks,
  type Levels,
  type Spark,
} from "./voice";

const LOUD: Levels = { level: 1, low: 1, mid: 1, high: 1 };

describe("ring shape", () => {
  it("closes every loop (same radius at 0 and 2π)", () => {
    const sim = createRingSim("listening");
    const levels = { level: 0.7, low: 0.8, mid: 0.5, high: 0.9 };
    for (let f = 0; f < 50; f++) advanceRing(sim, 16, "listening");
    for (let loop = 0; loop < 110; loop += 9) {
      expect(ringRadius(0, loop, 110, levels, sim)).toBeCloseTo(ringRadius(Math.PI * 2, loop, 110, levels, sim), 9);
    }
  });

  it("stays near a circle when silent and moves more with sound", () => {
    const sim = createRingSim("listening");
    const spread = (levels: Levels) => {
      let min = Infinity;
      let max = -Infinity;
      for (let i = 0; i < 360; i++) {
        const r = ringRadius((i / 360) * Math.PI * 2, 55, 110, levels, sim);
        min = Math.min(min, r);
        max = Math.max(max, r);
      }
      return max - min;
    };
    const quiet = spread(SILENT);
    const loud = spread(LOUD);
    expect(quiet).toBeLessThan(0.12);
    expect(loud).toBeGreaterThan(quiet * 2);
    expect(loud).toBeLessThan(0.45); // still a ring, never a blob
  });

  it("doesn't jump when the state changes", () => {
    const sim = createRingSim("idle");
    for (let f = 0; f < 120; f++) advanceRing(sim, 16, "idle");
    const before = ringRadius(1.2, 40, 110, SILENT, sim);
    advanceRing(sim, 16, "thinking"); // the fastest state
    const after = ringRadius(1.2, 40, 110, SILENT, sim);
    expect(Math.abs(after - before)).toBeLessThan(0.003);
  });

  it("blends into the new state over a few hundred ms", () => {
    const sim = createRingSim("idle");
    advanceRing(sim, 16, "error");
    expect(sim.motion.dim).toBeGreaterThan(0.9); // not switched at once
    for (let f = 0; f < 200; f++) advanceRing(sim, 16, "error");
    expect(sim.motion.dim).toBeCloseTo(0.35, 2);
    expect(sim.motion.comet).toBeCloseTo(0, 3);
  });

  it("swells on hover and squeezes on press", () => {
    const sim = createRingSim("idle");
    for (let f = 0; f < 60; f++) advanceRing(sim, 16, "idle", "hover");
    expect(sim.lift).toBeCloseTo(0.03, 3);
    for (let f = 0; f < 60; f++) advanceRing(sim, 16, "idle", "press");
    expect(sim.lift).toBeCloseTo(-0.04, 3);
  });

  it("keeps depth, width and heat in range", () => {
    const sim = createRingSim();
    for (let loop = 0; loop < 110; loop += 11) {
      for (let i = 0; i < 24; i++) {
        const d = fibreDepth((i / 24) * Math.PI * 2, loop, 110, sim);
        expect(d).toBeGreaterThanOrEqual(0);
        expect(d).toBeLessThanOrEqual(1);
      }
      expect(fibreWidth(loop)).toBeGreaterThanOrEqual(0.65);
      expect(fibreWidth(loop)).toBeLessThanOrEqual(1.35);
      expect(fibreHeat(loop, 110, 1)).toBeLessThanOrEqual(1);
    }
    expect(fibreHeat(55, 110, 0)).toBeGreaterThan(fibreHeat(0, 110, 0)); // amber in the middle
    expect(fibreHeat(0, 110, 1)).toBeGreaterThan(fibreHeat(0, 110, 0)); // hotter when loud
  });
});

describe("sparks, ripples, flicker", () => {
  it("bursts only on a real rise, never past the cap", () => {
    const sparks: Spark[] = [];
    emitSparks(sparks, 0.05, [0], 1, 1);
    expect(sparks).toHaveLength(0);
    emitSparks(sparks, 0.5, [0, 1], 1, 1);
    expect(sparks.length).toBeGreaterThan(5);
    for (let n = 0; n < 20; n++) emitSparks(sparks, 1, [0, 1, 2], 1, n);
    expect(sparks.length).toBe(MAX_SPARKS);
  });

  it("moves sparks outward and lets them die", () => {
    const sparks = emitSparks([], 0.5, [0], 1, 3);
    const x0 = sparks[0]!.x;
    stepSparks(sparks, 100);
    expect(sparks[0]!.x).toBeGreaterThan(x0);
    stepSparks(sparks, 2000);
    expect(sparks).toHaveLength(0);
  });

  it("spreads ripples out and fades them", () => {
    expect(rippleAt(0).alpha).toBe(1);
    expect(rippleAt(0.5).radius).toBeGreaterThan(rippleAt(0).radius);
    expect(rippleAt(5).alpha).toBe(0);
  });

  it("flickers once at the start of an error", () => {
    expect(errorFlicker(100)).toBeLessThan(1);
    expect(errorFlicker(1000)).toBe(1);
  });
});

describe("levels", () => {
  it("rises fast and falls slowly", () => {
    const up = smooth(0, 1, 60);
    const down = 1 - smooth(1, 0, 60);
    expect(up).toBeGreaterThan(0.6);
    expect(down).toBeLessThan(0.2);
    expect(smooth(0.5, 0.5, 16)).toBe(0.5);
  });

  it("splits speech into bands and ignores the noise floor", () => {
    const bins = new Uint8Array(1024); // 48 kHz → ~23 Hz per bin
    expect(bandLevels(bins, 48000)).toEqual(SILENT);
    bins.fill(10);
    expect(bandLevels(bins, 48000).level).toBe(0);
    for (let i = 4; i < 13; i++) bins[i] = 220; // ~90–300 Hz
    const l = bandLevels(bins, 48000);
    expect(l.low).toBeGreaterThan(0.8);
    expect(l.high).toBe(0);
    expect(l.level).toBeGreaterThan(0);
    expect(l.level).toBeLessThanOrEqual(1);
  });

  it("pulses on a word and settles", () => {
    expect(speechEnvelope(0, 6).level).toBeGreaterThan(speechEnvelope(600, 6).level);
    expect(speechEnvelope(5000, 6).level).toBeCloseTo(0.18, 2);
  });
});

describe("splitSentences", () => {
  it("keeps the unfinished tail", () => {
    expect(splitSentences("Ai trei sarcini azi. Prima e")).toEqual({ sentences: ["Ai trei sarcini azi."], rest: " Prima e" });
  });

  it("waits for a space after the dot unless the text is final", () => {
    expect(splitSentences("Gata.").sentences).toEqual([]);
    expect(splitSentences("Gata.", true)).toEqual({ sentences: ["Gata."], rest: "" });
  });

  it("doesn't split numbers or abbreviations", () => {
    const { sentences } = splitSentences("Oferta nr. 12 are 1.200,50 lei. Ok? Da! ", false);
    expect(sentences).toEqual(["Oferta nr. 12 are 1.200,50 lei.", "Ok?", "Da!"]);
  });

  it("ends a sentence at a line break and flushes the rest when final", () => {
    expect(splitSentences("- Sună la Ionescu\n- Trimite oferta", true).sentences).toEqual(["- Sună la Ionescu", "- Trimite oferta"]);
  });
});

describe("speakable", () => {
  it("drops markdown, links and ids", () => {
    expect(speakable("**Ferma Ionescu** are [oferta](https://x.ro/a) gata: https://app.ro/deals/k57d1d2c3abcdefghijklmnop")).toBe("Ferma Ionescu are oferta gata:");
    expect(speakable("- Sună la *Popescu*")).toBe("Sună la Popescu");
    expect(speakable("### Azi")).toBe("Azi");
  });

  it("returns nothing for punctuation only", () => {
    expect(speakable(" — ")).toBe("");
    expect(speakable("https://x.ro")).toBe("");
  });
});
