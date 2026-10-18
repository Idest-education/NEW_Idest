import { pageTitle } from "../../../lib/server-locale";
import { SignUpChooser } from "../../../components/sign-up-chooser";

export const generateMetadata = pageTitle("signUp");

export default async function SignUpPage({ params }: { params: Promise<{ "sign-up"?: string[] }> }) {
  const step = Boolean((await params)["sign-up"]?.length);
  return (
    <div className="page" style={{ justifyItems: "center" }}>
      <SignUpChooser step={step} />
    </div>
  );
}
