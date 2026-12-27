import { useEffect, useState } from "react";

/** Hash routes, so the static build needs no server rewrites: #/leads, #/leads/<id>. */
export type Route =
  | { page: "dashboard" }
  | { page: "leads" }
  | { page: "lead"; id: string; tab: string }
  | { page: "run" }
  | { page: "assistant" };

export function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (parts[0] === "leads" && parts[1]) return { page: "lead", id: decodeURIComponent(parts[1]), tab: parts[2] ?? "overview" };
  if (parts[0] === "leads") return { page: "leads" };
  if (parts[0] === "run") return { page: "run" };
  if (parts[0] === "assistant") return { page: "assistant" };
  return { page: "dashboard" };
}

export const href = {
  dashboard: "#/",
  leads: "#/leads",
  lead: (id: string, tab?: string) => `#/leads/${encodeURIComponent(id)}${tab && tab !== "overview" ? `/${tab}` : ""}`,
  run: "#/run",
  assistant: "#/assistant",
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
