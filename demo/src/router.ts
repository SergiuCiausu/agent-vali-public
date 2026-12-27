import { useEffect, useState } from "react";

/**
 * Hash routes, so the static build needs no server rewrites. The paths follow the real
 * app's (#/deals, #/comenzi, #/monitor-ai…), with "#/" as "Azi" instead of the voice home.
 */
export type Route =
  | { page: "dashboard" }
  | { page: "voice" }
  | { page: "leads" }
  | { page: "lead"; id: string; tab: string }
  | { page: "runs" }
  | { page: "deals" }
  | { page: "deal"; id: string; tab: string }
  | { page: "orders" }
  | { page: "deliveries" }
  | { page: "assistant" }
  | { page: "monitor" }
  | { page: "more" };

export function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  const [a, b, c] = parts;
  if (a === "leads" && b) return { page: "lead", id: b, tab: c ?? "overview" };
  if (a === "deals" && b) return { page: "deal", id: b, tab: c ?? "acum" };
  const simple: Record<string, Route["page"]> = {
    voce: "voice",
    leads: "leads",
    runs: "runs",
    deals: "deals",
    comenzi: "orders",
    livrari: "deliveries",
    assistant: "assistant",
    "monitor-ai": "monitor",
    "mai-mult": "more",
  };
  const page = a ? simple[a] : undefined;
  return page ? ({ page } as Route) : { page: "dashboard" };
}

export const href = {
  dashboard: "#/",
  voice: "#/voce",
  leads: "#/leads",
  lead: (id: string, tab?: string) => `#/leads/${encodeURIComponent(id)}${tab && tab !== "overview" ? `/${tab}` : ""}`,
  runs: "#/runs",
  deals: "#/deals",
  deal: (id: string, tab?: string) => `#/deals/${encodeURIComponent(id)}${tab && tab !== "acum" ? `/${tab}` : ""}`,
  orders: "#/comenzi",
  deliveries: "#/livrari",
  assistant: "#/assistant",
  monitor: "#/monitor-ai",
  more: "#/mai-mult",
};

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(window.location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parse(window.location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}
