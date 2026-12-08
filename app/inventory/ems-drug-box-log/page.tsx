import { redirect } from "next/navigation";
import EmsInventorySwitch from "@/components/inventory/EmsInventorySwitch";
import DrugBoxInventoryControlLog from "@/components/ems/DrugBoxInventoryControlLog";
import { getCurrentMember } from "@/lib/current-member";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export default async function DepartmentDrugBoxLogPage() {
  const supabase = await createSupabaseServerClient();
  const member = await getCurrentMember(supabase);
  if (!member?.departmentId) redirect("/login");
  return <div className="mx-auto max-w-7xl space-y-5"><EmsInventorySwitch activeView="drug-box-log" showDrugBoxLog /><DrugBoxInventoryControlLog mode="desktop" /></div>;
}
