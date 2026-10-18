import { pageTitle } from "../../lib/server-locale";
import { GradersView } from "../../components/graders-view";
import { RoleGate } from "../../components/session";

export const generateMetadata = pageTitle("graders");

export default function GradersPage() {
  return (
    <RoleGate access="teacher">
      <GradersView />
    </RoleGate>
  );
}
