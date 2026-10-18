import { pageTitle } from "../../../lib/server-locale";
import { ExamTaker } from "../../../components/exam-taker";

export const generateMetadata = pageTitle("exam");

/** The public exam link. No sidebar: the shell renders /x/ pages bare. */
export default async function ExamLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ExamTaker key={token} token={token} />;
}
