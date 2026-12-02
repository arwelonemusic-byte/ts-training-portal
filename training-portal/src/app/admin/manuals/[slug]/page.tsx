import Link from "next/link";
import { getAdminActor } from "@/lib/auth/admin";
import {
  getCmsStore,
  getCoreTierMetas,
  listAvailableAnimations,
} from "@/lib/cms/store";
import AdminForbidden from "@/components/admin/AdminForbidden";
import ManualEditor from "@/components/admin/ManualEditor";

export const dynamic = "force-dynamic";

export default async function EditManualPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const actor = await getAdminActor();
  if (!actor) {
    return <AdminForbidden />;
  }

  const { slug } = await params;
  const store = getCmsStore();
  const manual = await store.getManual(slug);
  if (!manual) {
    return (
      <div className="mx-auto max-w-xl px-6 py-16 text-center">
        <h1 className="mb-3 text-2xl font-bold text-text-primary">
          Статья не найдена
        </h1>
        <Link href="/admin" className="text-sm text-accent-red hover:underline">
          ← Вернуться к списку статей
        </Link>
      </div>
    );
  }

  const [revisions, customTiers, animations] = await Promise.all([
    store.listRevisions(slug),
    store.listCustomTiers(),
    listAvailableAnimations(),
  ]);

  return (
    <ManualEditor
      mode="edit"
      initialManual={manual}
      initialRevisions={revisions}
      initialCustomTiers={customTiers}
      coreTiers={getCoreTierMetas()}
      animations={animations}
    />
  );
}
