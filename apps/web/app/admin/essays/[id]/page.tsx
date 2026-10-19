import { pageTitle } from "../../../../lib/server-locale";
import { AdminEssay } from "../../../../components/admin-essay";

export const generateMetadata = pageTitle("admin");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminEssay key={id} id={id} />;
}
