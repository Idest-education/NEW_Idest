import { pageTitle } from "../../lib/server-locale";
import { BatchesView } from "../../components/batches-view";
import { RoleGate } from "../../components/session";

export const generateMetadata = pageTitle("batches");

export default function BatchesPage() {
  return (
    <RoleGate access="teacher">
      <BatchesView />
    </RoleGate>
  );
}
