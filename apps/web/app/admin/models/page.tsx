import { pageTitle } from "../../../lib/server-locale";
import { AdminModels } from "../../../components/admin-models";

export const generateMetadata = pageTitle("admin");

export default function Page() {
  return <AdminModels />;
}
