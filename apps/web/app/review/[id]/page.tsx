import { pageTitle } from "../../../lib/server-locale";
import { Review } from "../../../components/review";
import { RoleGate } from "../../../components/session";

export const generateMetadata = pageTitle("review");

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RoleGate access="teacher">
      <Review key={id} id={id} />
    </RoleGate>
  );
}
