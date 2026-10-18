import { pageTitle } from "../../../lib/server-locale";
import { ExamDetail } from "../../../components/exam-detail";
import { RoleGate } from "../../../components/session";

export const generateMetadata = pageTitle("exams");

export default async function ExamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RoleGate access="teacher">
      <ExamDetail key={id} id={id} />
    </RoleGate>
  );
}
