import type { ReactNode } from "react";
import { AdminNav } from "../../components/admin-nav";
import { RoleGate } from "../../components/session";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate access="admin">
      <div className="page" style={{ paddingBottom: 0 }}>
        <AdminNav />
      </div>
      {children}
    </RoleGate>
  );
}
