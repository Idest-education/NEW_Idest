import type { Metadata } from "next";
import { serverMessages } from "../../../lib/server-locale";
import { ResultView } from "../../../components/result-view";

export async function generateMetadata(): Promise<Metadata> {
  const t = (await serverMessages()).meta;
  return { title: t.result, description: t.resultDescription };
}

export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ResultView key={id} id={id} />;
}
