import { pageTitle } from "../../../lib/server-locale";
import { NewExam } from "../../../components/new-exam";
import { RoleGate } from "../../../components/session";

export const generateMetadata = pageTitle("exams");

export default function NewExamPage() {
  return (
    <RoleGate access="teacher">
      <NewExam />
    </RoleGate>
  );
}
