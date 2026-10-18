import { pageTitle } from "../../lib/server-locale";
import { ExamsView } from "../../components/exams-view";
import { RoleGate } from "../../components/session";

export const generateMetadata = pageTitle("exams");

export default function ExamsPage() {
  return (
    <RoleGate access="teacher">
      <ExamsView />
    </RoleGate>
  );
}
