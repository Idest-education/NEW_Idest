import { pageTitle } from "../../../lib/server-locale";
import { EditGrader } from "../../../components/edit-grader";
import { RoleGate } from "../../../components/session";

export const generateMetadata = pageTitle("graders");

export default async function GraderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RoleGate access="teacher">
      <EditGrader key={id} id={id} />
    </RoleGate>
  );
}
