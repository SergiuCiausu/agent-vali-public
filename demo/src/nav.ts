import {
  Activity,
  AudioLines,
  Ellipsis,
  History,
  House,
  KanbanSquare,
  MessageCircle,
  Package,
  Target,
  Truck,
  type LucideIcon,
} from "lucide-react";
import type { Bi } from "./i18n";
import { href, type Route } from "./router";

export type NavGroup = "prospect" | "sales" | "more";
export type NavItem = { key: Route["page"]; href: string; label: Bi; icon: LucideIcon; group?: NavGroup };

export const GROUP_LABEL: Record<NavGroup, Bi> = {
  prospect: { en: "Prospecting", ro: "Prospectare" },
  sales: { en: "Sales", ro: "Vânzări" },
  more: { en: "More", ro: "Mai mult" },
};

/** The real app's sidebar order, cut to the pages this demo has. */
export const NAV: NavItem[] = [
  { key: "voice", href: href.voice, label: { en: "Voice assistant", ro: "Asistent vocal" }, icon: AudioLines },
  { key: "dashboard", href: href.dashboard, label: { en: "Today", ro: "Azi" }, icon: House },
  { key: "leads", href: href.leads, label: { en: "Leads", ro: "Leaduri" }, icon: Target, group: "prospect" },
  { key: "deals", href: href.deals, label: { en: "Opportunities", ro: "Oportunități" }, icon: KanbanSquare, group: "sales" },
  { key: "orders", href: href.orders, label: { en: "Orders", ro: "Comenzi" }, icon: Package, group: "sales" },
  { key: "deliveries", href: href.deliveries, label: { en: "Deliveries", ro: "Livrări" }, icon: Truck, group: "sales" },
  { key: "assistant", href: href.assistant, label: { en: "Assistant", ro: "Asistent" }, icon: MessageCircle },
];

/** In the real app these sit under "Mai mult". */
export const MORE_ITEMS: NavItem[] = [
  { key: "runs", href: href.runs, label: { en: "Runs", ro: "Rulări" }, icon: History, group: "more" },
  { key: "monitor", href: href.monitor, label: { en: "AI monitor", ro: "Monitor AI" }, icon: Activity, group: "more" },
];

export const MORE: NavItem = { key: "more", href: href.more, label: { en: "More", ro: "Mai mult" }, icon: Ellipsis };

/** Mobile bottom tabs; the rest sit under "Mai mult". */
export const TAB_KEYS: Route["page"][] = ["dashboard", "leads", "deals", "assistant"];

export function navSections(items: NavItem[]): Array<{ group: NavGroup | null; items: NavItem[] }> {
  const out: Array<{ group: NavGroup | null; items: NavItem[] }> = [];
  for (const item of items) {
    const group = item.group ?? null;
    const last = out[out.length - 1];
    if (last && last.group === group) last.items.push(item);
    else out.push({ group, items: [item] });
  }
  return out;
}

/** Which nav entry a route lights up: a lead under Leads, a deal under Opportunities. */
export function activeKey(route: Route): Route["page"] {
  if (route.page === "lead") return "leads";
  if (route.page === "deal") return "deals";
  return route.page;
}
