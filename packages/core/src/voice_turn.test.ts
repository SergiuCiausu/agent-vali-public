import { describe, expect, it } from "vitest";
import {
  clampRate, createEndpointer, endpointDecision, ENDPOINT_DEFAULTS, hearLevel, hearText, rankVoices, utteranceDeadlineMs, voiceScore, voiceThreshold,
} from "./voice_turn";

/** Feeds a level every 50 ms from `from` to `to`. */
function feed(e: ReturnType<typeof createEndpointer>, level: number, from: number, to: number) {
  let x = e;
  for (let t = from; t < to; t += 50) x = hearLevel(x, level, t);
  return x;
}

/** Speech: loud syllables with short quiet gaps, like real words. */
function speech(e: ReturnType<typeof createEndpointer>, from: number, to: number) {
  let x = e;
  for (let t = from; t < to; t += 50) x = hearLevel(x, (t / 50) % 4 === 3 ? 0.03 : 0.6, t);
  return x;
}

describe("end of speech", () => {
  it("keeps listening through a short pause and ends after 1.6 s of quiet", () => {
    let e = createEndpointer(0);
    e = feed(e, 0.02, 0, 500); // room
    e = hearText(feed(e, 0.5, 500, 1500), 1400); // "pune-mi un to-do"
    e = feed(e, 0.02, 1500, 2300); // 0.8 s pause
    expect(endpointDecision(e, 2300)).toBe("listening");
    e = hearText(feed(e, 0.5, 2300, 3000), 2950); // "mâine la zece"
    e = feed(e, 0.02, 3000, 4500);
    expect(endpointDecision(e, 4500)).toBe("listening");
    expect(endpointDecision(e, 3000 + ENDPOINT_DEFAULTS.silenceMs)).toBe("silence");
  });

  it("new words from recognition count as talking even when the mic is quiet", () => {
    let e = createEndpointer(0);
    e = hearText(e, 1000);
    e = feed(e, 0.01, 1000, 2500);
    e = hearText(e, 2500);
    expect(endpointDecision(e, 3500)).toBe("listening");
    expect(endpointDecision(e, 4200)).toBe("silence");
  });

  it("gives up when nothing is heard, but not while someone is talking", () => {
    let e = feed(createEndpointer(0), 0.02, 0, 9000);
    expect(endpointDecision(e, 9000)).toBe("no-speech");
    e = speech(createEndpointer(0), 0, 9000); // talking, recognition hasn't caught up yet
    expect(endpointDecision(e, 9000)).toBe("listening");
  });

  it("stops at the maximum length", () => {
    const e = hearText(createEndpointer(0), 59_900);
    expect(endpointDecision(e, 60_000)).toBe("max");
  });

  it("learns a noisy room so fan noise doesn't keep the turn open", () => {
    let e = feed(createEndpointer(0), 0.2, 0, 20_000);
    expect(voiceThreshold(e)).toBeGreaterThan(0.2);
    e = hearText(e, 20_000);
    e = feed(e, 0.2, 20_000, 22_000);
    expect(endpointDecision(e, 22_000)).toBe("silence");
  });
});

describe("voices", () => {
  const v = (name: string, lang: string, localService: boolean) => ({ name, lang, localService });

  it("ranks Natural, then Google, then online, then local; drops other languages", () => {
    const list = [
      v("Microsoft Andrei - Romanian (Romania)", "ro-RO", true),
      v("Google US English", "en-US", false),
      v("Google română", "ro-RO", false),
      v("Microsoft Alina Online (Natural) - Romanian (Romania)", "ro-RO", false),
      v("Ioana", "ro_RO", true),
    ];
    expect(rankVoices(list).map((x) => x.name)).toEqual([
      "Microsoft Alina Online (Natural) - Romanian (Romania)",
      "Google română",
      "Microsoft Andrei - Romanian (Romania)",
      "Ioana",
    ]);
    expect(voiceScore(list[1]!)).toBe(-1);
  });

  it("keeps the rate in range and gives long text more time", () => {
    expect(clampRate(3)).toBe(1.4);
    expect(clampRate(Number.NaN)).toBe(1.05);
    expect(clampRate(1.07)).toBe(1.05);
    expect(utteranceDeadlineMs("a".repeat(120))).toBeGreaterThan(utteranceDeadlineMs("scurt"));
    expect(utteranceDeadlineMs("a".repeat(120), 1.4)).toBeLessThan(utteranceDeadlineMs("a".repeat(120), 0.8));
  });
});
