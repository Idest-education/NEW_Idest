import { pageTitle } from "../../../../lib/server-locale";
import { AdminUser } from "../../../../components/admin-user";

export const generateMetadata = pageTitle("admin");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminUser key={id} id={id} />;
}
