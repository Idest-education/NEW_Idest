import { pageTitle } from "../../lib/server-locale";
import { AdminView } from "../../components/admin-view";

export const generateMetadata = pageTitle("admin");

export default function AdminPage() {
  return <AdminView />;
}
