import { pageTitle } from "../../../lib/server-locale";
import { GraderEditor } from "../../../components/grader-editor";
import { RoleGate } from "../../../components/session";

export const generateMetadata = pageTitle("graders");

export default function NewGraderPage() {
  return (
    <RoleGate access="teacher">
      <GraderEditor />
    </RoleGate>
  );
}
