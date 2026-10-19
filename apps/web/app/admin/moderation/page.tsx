import { pageTitle } from "../../../lib/server-locale";
import { AdminModeration } from "../../../components/admin-moderation";

export const generateMetadata = pageTitle("admin");

export default function Page() {
  return <AdminModeration />;
}
