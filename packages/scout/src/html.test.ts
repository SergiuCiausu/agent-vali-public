import { describe, expect, it } from "vitest";
import { canonSizes, fold } from "./html.ts";

describe("canonSizes", () => {
  it.each([
    ["3x2,5", "3x2p5"],
    ["3 x 2.5 mm", "3x2p5 mm"],
    ["cyy-f-3-x-2-5-mmp-100-m", "cyy-f-3x2p5-mmp-100-m"],
    ["5x1,5", "5x1p5"],
    ["2,5 mm", "2p5 mm"],
    ["m8x20", "m8x20"],
    ["3x2-50-m", "3x2-50-m"],
    ["600/-1000-3-x-2-5-mmp", "600/-1000-3x2p5-mmp"],
    ["cablu-nym-j-3x2-5-mm-gri", "cablu-nym-j-3x2p5-mm-gri"],
    ["Cablu Nym-j 3x2, 5 Mm²", "cablu nym-j 3x2p5 mm²"],
  ])("%s → %s", (input, out) => expect(canonSizes(fold(input))).toBe(out));
});
