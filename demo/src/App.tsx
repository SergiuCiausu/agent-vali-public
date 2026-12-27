import { useEffect } from "react";
import { Shell } from "./components/shell";
import { useI18n } from "./i18n";
import { useRoute } from "./router";
import { NAV, MORE_ITEMS, MORE } from "./nav";
import { Dashboard } from "./pages/dashboard";
import { VoicePage } from "./pages/voice";
import { Leads } from "./pages/leads";
import { LeadPage } from "./pages/lead";
import { RunPage } from "./pages/run";
import { DealsPage } from "./pages/deals";
import { DealPage } from "./pages/deal";
import { OrdersPage } from "./pages/orders";
import { DeliveriesPage } from "./pages/deliveries";
import { Assistant } from "./pages/assistant";
import { MonitorPage } from "./pages/monitor";
import { MorePage } from "./pages/more";

export function App() {
  const route = useRoute();
  const { t } = useI18n();
  useEffect(() => {
    const item = [...NAV, ...MORE_ITEMS, MORE].find((n) => n.key === route.page);
    const extra = { lead: { en: "Lead", ro: "Lead" }, deal: { en: "Opportunity", ro: "Oportunitate" } } as const;
    const label = item?.label ?? (route.page === "lead" || route.page === "deal" ? extra[route.page] : { en: "Today", ro: "Azi" });
    document.title = `${t(label)} · Agent Vali demo`;
  }, [route.page, t]);

  // The voice home is full-screen in the real app too: no sidebar.
  if (route.page === "voice") return <VoicePage />;

  return (
    <Shell route={route}>
      {route.page === "dashboard" && <Dashboard />}
      {route.page === "leads" && <Leads />}
      {route.page === "lead" && <LeadPage id={route.id} tab={route.tab} />}
      {route.page === "runs" && <RunPage />}
      {route.page === "deals" && <DealsPage />}
      {route.page === "deal" && <DealPage id={route.id} tab={route.tab} />}
      {route.page === "orders" && <OrdersPage />}
      {route.page === "deliveries" && <DeliveriesPage />}
      {route.page === "assistant" && <Assistant />}
      {route.page === "monitor" && <MonitorPage />}
      {route.page === "more" && <MorePage />}
    </Shell>
  );
}
