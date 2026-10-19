import { pageTitle } from "../../../lib/server-locale";
import { AdminAudit } from "../../../components/admin-audit";

export const generateMetadata = pageTitle("admin");

export default function Page() {
  return <AdminAudit />;
}
