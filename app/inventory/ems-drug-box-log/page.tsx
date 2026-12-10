import { redirect } from "next/navigation";
import EmsInventorySwitch from "@/components/inventory/EmsInventorySwitch";
import DrugBoxInventoryControlLog from "@/components/ems/DrugBoxInventoryControlLog";
import { getCurrentMember } from "@/lib/current-member";
import { createSupabaseServerClient } from "@/lib/supabase-server";
const RED_OAK_ID="82f50d14-216a-4dd1-80f4-58459dc97b97";
export const dynamic="force-dynamic";
export default async function RedOakDrugBoxLogPage(){
 const supabase=await createSupabaseServerClient(), member=await getCurrentMember(supabase);
 if(!member?.departmentId) redirect("/login");
 if(member.departmentId!==RED_OAK_ID) redirect("/inventory/ems-bags");
 return <div className="mx-auto max-w-7xl space-y-5"><EmsInventorySwitch activeView="drug-box-log" showDrugBoxLog/><DrugBoxInventoryControlLog mode="desktop"/></div>;
}