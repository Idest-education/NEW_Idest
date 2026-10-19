import { pageTitle } from "../../../lib/server-locale";
import { AdminUsers } from "../../../components/admin-users";

export const generateMetadata = pageTitle("admin");

export default function Page() {
  return <AdminUsers />;
}
