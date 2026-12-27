import { useEffect } from "react";
import { Shell } from "./components/shell";
import { useI18n } from "./i18n";
import { useRoute } from "./router";
import { Dashboard } from "./pages/dashboard";
import { Leads } from "./pages/leads";
import { LeadPage } from "./pages/lead";
import { RunPage } from "./pages/run";
import { Assistant } from "./pages/assistant";
import { QuotesPage } from "./pages/quotes";
import { OfferPage } from "./pages/offer";
import { OrdersPage } from "./pages/orders";
import { VoicePage } from "./pages/voice";
import { MonitorPage } from "./pages/monitor";

export function App() {
  const route = useRoute();
  const { t } = useI18n();
  useEffect(() => {
    const titles = {
      dashboard: { en: "Dashboard", ro: "Panou" },
      leads: { en: "Leads", ro: "Leaduri" },
      lead: { en: "Lead", ro: "Lead" },
      run: { en: "Run discovery", ro: "Rulează descoperirea" },
      assistant: { en: "Assistant", ro: "Asistent" },
      quotes: { en: "Supplier quotes", ro: "Oferte furnizori" },
      offer: { en: "Offer", ro: "Ofertă" },
      orders: { en: "Orders & delivery", ro: "Comenzi și livrări" },
      voice: { en: "Voice", ro: "Voce" },
      monitor: { en: "AI monitor", ro: "Monitor AI" },
    };
    document.title = `${t(titles[route.page])} · Agent Vali demo`;
  }, [route.page, t]);
  return (
    <Shell route={route}>
      {route.page === "dashboard" && <Dashboard />}
      {route.page === "leads" && <Leads />}
      {route.page === "lead" && <LeadPage id={route.id} tab={route.tab} />}
      {route.page === "run" && <RunPage />}
      {route.page === "assistant" && <Assistant />}
      {route.page === "quotes" && <QuotesPage />}
      {route.page === "offer" && <OfferPage />}
      {route.page === "orders" && <OrdersPage />}
      {route.page === "voice" && <VoicePage />}
      {route.page === "monitor" && <MonitorPage />}
    </Shell>
  );
}
