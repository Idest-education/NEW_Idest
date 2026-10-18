import { pageTitle } from "../../lib/server-locale";
import { AccountView } from "../../components/account-view";
import { RoleGate } from "../../components/session";

export const generateMetadata = pageTitle("account");

export default function AccountPage() {
  return (
    <RoleGate access="signed-in">
      <AccountView />
    </RoleGate>
  );
}
