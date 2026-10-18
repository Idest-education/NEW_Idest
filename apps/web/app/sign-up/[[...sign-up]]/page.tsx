import { SignUp } from "@clerk/nextjs";
import { pageTitle } from "../../../lib/server-locale";

export const generateMetadata = pageTitle("signUp");

export default function SignUpPage() {
  return (
    <div className="page" style={{ justifyItems: "center" }}>
      <SignUp />
    </div>
  );
}
