import { pageTitle } from "../../../lib/server-locale";
import { AdminQuestions } from "../../../components/admin-questions";

export const generateMetadata = pageTitle("admin");

export default function Page() {
  return <AdminQuestions />;
}
