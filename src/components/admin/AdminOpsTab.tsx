"use client";

import { AdminOpsHealthPanel } from "../pass11-admin-ops";

export function AdminOpsTab() {
  return (
    <div className="admin-tab-panel" data-testid="admin-tab-panel-ops">
      <AdminOpsHealthPanel />
    </div>
  );
}
