import { describe, expect, it } from "vitest";
import { chatModelOf, DEFAULT_CHAT_MODEL } from "./chat_models";

describe("the chat's model picker", () => {
  it("keeps a known pick", () => {
    expect(chatModelOf({ tier: "opus", effort: "high" })).toEqual({ tier: "opus", effort: "high" });
  });

  it("falls back to the default for anything else, and to the tier's own effort", () => {
    expect(chatModelOf(undefined)).toEqual(DEFAULT_CHAT_MODEL);
    expect(chatModelOf({ tier: "fable", effort: "max" })).toEqual(DEFAULT_CHAT_MODEL);
    expect(chatModelOf({ tier: "opus" })).toEqual({ tier: "opus", effort: "medium" });
    expect(chatModelOf("sonnet")).toEqual(DEFAULT_CHAT_MODEL);
  });

});
