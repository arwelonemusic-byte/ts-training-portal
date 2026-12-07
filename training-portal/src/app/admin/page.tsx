import { getAdminActor } from "@/lib/auth/admin";
import { getCmsStore } from "@/lib/cms/store";
import { listRoleChoices } from "@/lib/cms/structure";
import AdminDashboard from "@/components/admin/AdminDashboard";
import AdminForbidden from "@/components/admin/AdminForbidden";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const actor = await getAdminActor();
  if (!actor) {
    return <AdminForbidden />;
  }

  const store = getCmsStore();
  const [manuals, tabs, tiers, roleChoices] = await Promise.all([
    store.listManuals(),
    store.listTabs(),
    store.listTiers(),
    listRoleChoices(store),
  ]);

  return (
    <AdminDashboard
      initialManuals={manuals}
      initialTabs={tabs}
      initialTiers={tiers}
      roleChoices={roleChoices}
    />
  );
}
