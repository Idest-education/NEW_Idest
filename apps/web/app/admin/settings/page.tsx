import { pageTitle } from "../../../lib/server-locale";
import { AdminSettings } from "../../../components/admin-settings";

export const generateMetadata = pageTitle("admin");

export default function Page() {
  return <AdminSettings />;
}
