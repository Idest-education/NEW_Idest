import { pageTitle } from "../../lib/server-locale";
import { HelpView } from "../../components/help-view";
import { RoleGate } from "../../components/session";

export const generateMetadata = pageTitle("help");

export default function HelpPage() {
  return (
    <RoleGate access="signed-in">
      <HelpView />
    </RoleGate>
  );
}
