import { getAdminActor } from "@/lib/auth/admin";
import {
  getCmsStore,
  listAvailableAnimations,
} from "@/lib/cms/store";
import AdminForbidden from "@/components/admin/AdminForbidden";
import ManualEditor from "@/components/admin/ManualEditor";

export const dynamic = "force-dynamic";

export default async function NewManualPage({
  searchParams,
}: {
  searchParams: Promise<{ tierId?: string; placement?: string }>;
}) {
  const actor = await getAdminActor();
  if (!actor) {
    return <AdminForbidden />;
  }

  const query = await searchParams;
  const store = getCmsStore();
  const [tabs, tiers, animations] = await Promise.all([
    store.listTabs(),
    store.listTiers(),
    listAvailableAnimations(),
  ]);

  return (
    <ManualEditor
      mode="create"
      tabs={tabs}
      tiers={tiers}
      animations={animations}
      defaultTierId={query.tierId ?? null}
      defaultPlacement={query.placement === "unlisted" ? "unlisted" : "tier"}
    />
  );
}
