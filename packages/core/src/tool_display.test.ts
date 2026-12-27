import { describe, expect, it } from "vitest";
import { answerDisplay, CARD_ONLY_TOOLS, toolDisplay, type ToolSeen } from "./tool_display";

const done = (name: string, carded = true): ToolSeen => ({ name, state: "done", carded });

describe("toolDisplay", () => {
  it("labels known tools and defaults the rest to card+text", () => {
    expect(toolDisplay("getToday")).toBe("card");
    expect(toolDisplay("getDeliveryStatus")).toBe("card+text");
    expect(toolDisplay("createTodo")).toBe("card+text");
    expect(toolDisplay("nope")).toBe("card+text");
  });

  it("lists the card-only tools", () => {
    expect(CARD_ONLY_TOOLS).toEqual(["getToday", "listTodos", "findDeals", "searchLeads", "getLead", "askItemScope", "matchProvidersForDeal", "getWebSearchResults", "getKpis", "getNotifications", "listDeliveries", "getRequestsInProgress"]);
  });
});

describe("answerDisplay", () => {
  it("is card-only when every tool is card and showed a real card", () => {
    expect(answerDisplay([done("getToday")])).toBe("card");
    expect(answerDisplay([done("findDeals"), done("getLead")])).toBe("card");
  });

  it("shows the text with no tools", () => {
    expect(answerDisplay([])).toBe("card+text");
  });

  it("shows the text when any tool is card+text", () => {
    expect(answerDisplay([done("findDeals"), done("getDeliveryStatus")])).toBe("card+text");
    expect(answerDisplay([done("getDeal")])).toBe("card+text");
  });

  it("shows the text when a card fell back to AutoCard", () => {
    expect(answerDisplay([done("getToday", false)])).toBe("card+text");
  });

  it("shows the text on errors, writes and confirm cards", () => {
    expect(answerDisplay([{ name: "getToday", state: "error", carded: false }])).toBe("card+text");
    expect(answerDisplay([done("getToday"), { name: "createTodo", state: "confirm", carded: false }])).toBe("card+text");
    expect(answerDisplay([{ name: "getToday", state: "declined", carded: false }])).toBe("card+text");
  });

  it("keeps the text while card tools are still running, then hides it", () => {
    expect(answerDisplay([{ name: "getToday", state: "running", carded: false }])).toBe("card+text");
    expect(answerDisplay([done("findDeals"), { name: "getLead", state: "running", carded: false }])).toBe("card");
  });

  it("shows the text as soon as a running tool is card+text", () => {
    expect(answerDisplay([done("findDeals"), { name: "getDeliveryStatus", state: "running", carded: false }])).toBe("card+text");
  });
});
