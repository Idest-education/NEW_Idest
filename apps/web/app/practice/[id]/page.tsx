import { pageTitle } from "../../../lib/server-locale";
import { PracticeWriter } from "../../../components/practice-writer";

export const generateMetadata = pageTitle("practice");

export default async function PracticeQuestionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PracticeWriter key={id} id={id} />;
}
