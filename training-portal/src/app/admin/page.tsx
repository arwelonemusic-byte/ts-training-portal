import { getAdminActor } from "@/lib/auth/admin";
import { getCmsStore, getCoreTierMetas } from "@/lib/cms/store";
import AdminDashboard from "@/components/admin/AdminDashboard";
import AdminForbidden from "@/components/admin/AdminForbidden";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const actor = await getAdminActor();
  if (!actor) {
    return <AdminForbidden />;
  }

  const store = getCmsStore();
  const [manuals, customTiers] = await Promise.all([
    store.listManuals(),
    store.listCustomTiers(),
  ]);

  return (
    <AdminDashboard
      initialManuals={manuals}
      initialCustomTiers={customTiers}
      coreTiers={getCoreTierMetas()}
    />
  );
}
