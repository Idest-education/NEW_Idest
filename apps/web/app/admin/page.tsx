import { pageTitle } from "../../lib/server-locale";
import { AdminView } from "../../components/admin-view";
import { RoleGate } from "../../components/session";

export const generateMetadata = pageTitle("admin");

export default function AdminPage() {
  return (
    <RoleGate access="admin">
      <AdminView />
    </RoleGate>
  );
}
