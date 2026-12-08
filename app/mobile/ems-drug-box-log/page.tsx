import { redirect } from "next/navigation";
import DrugBoxInventoryControlLog from "@/components/ems/DrugBoxInventoryControlLog";
import { getCurrentMember } from "@/lib/current-member";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export default async function MobileDrugBoxLogPage() {
  const supabase = await createSupabaseServerClient();
  const member = await getCurrentMember(supabase);
  if (!member?.departmentId) redirect("/login");
  return <div className="min-h-screen bg-[#080808] px-4 py-5 pb-10"><DrugBoxInventoryControlLog mode="mobile" /></div>;
}
