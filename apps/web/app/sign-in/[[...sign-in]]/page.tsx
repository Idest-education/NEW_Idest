import { SignIn } from "@clerk/nextjs";
import { pageTitle } from "../../../lib/server-locale";

export const generateMetadata = pageTitle("signIn");

export default function SignInPage() {
  return (
    <div className="page" style={{ justifyItems: "center" }}>
      <SignIn />
    </div>
  );
}
