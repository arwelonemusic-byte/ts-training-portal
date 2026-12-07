import HomeClient from "@/components/HomeClient";
import { getMergedCatalog, type CatalogTab } from "@/lib/cms/store";

export const dynamic = "force-dynamic";

export default async function Home() {
  let tabs: CatalogTab[] = [];
  try {
    tabs = (await getMergedCatalog({ includeDrafts: false })).tabs;
  } catch (err) {
    console.error("Failed to load catalog:", err);
  }
  return <HomeClient tabs={tabs} />;
}
