import { pageTitle } from "../../../lib/server-locale";
import { NewBatch } from "../../../components/new-batch";
import { RoleGate } from "../../../components/session";

export const generateMetadata = pageTitle("newBatch");

export default function NewBatchPage() {
  return (
    <RoleGate access="teacher">
      <NewBatch />
    </RoleGate>
  );
}
