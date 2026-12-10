import { redirect } from "next/navigation";
import DrugBoxInventoryControlLog from "@/components/ems/DrugBoxInventoryControlLog";
import { getCurrentMember } from "@/lib/current-member";
import { createSupabaseServerClient } from "@/lib/supabase-server";
const RED_OAK_ID="82f50d14-216a-4dd1-80f4-58459dc97b97";
export const dynamic="force-dynamic";
export default async function MobileRedOakDrugBoxLogPage(){
 const supabase=await createSupabaseServerClient(), member=await getCurrentMember(supabase);
 if(!member?.departmentId) redirect("/login");
 if(member.departmentId!==RED_OAK_ID) redirect("/mobile/ems-bag-check");
 return <div className="min-h-screen bg-[#080808] px-4 py-5 pb-10"><DrugBoxInventoryControlLog mode="mobile"/></div>;
}