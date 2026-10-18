import { pageTitle } from "../../lib/server-locale";
import { HistoryView } from "../../components/history-view";
import { RoleGate } from "../../components/session";

export const generateMetadata = pageTitle("history");

export default function HistoryPage() {
  return (
    <RoleGate access="teacher">
      <HistoryView />
    </RoleGate>
  );
}
