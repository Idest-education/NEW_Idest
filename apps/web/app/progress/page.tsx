import { pageTitle } from "../../lib/server-locale";
import { ProgressView } from "../../components/progress-view";
import { RoleGate } from "../../components/session";

export const generateMetadata = pageTitle("progress");

export default function ProgressPage() {
  return (
    <RoleGate access="member">
      <ProgressView />
    </RoleGate>
  );
}
