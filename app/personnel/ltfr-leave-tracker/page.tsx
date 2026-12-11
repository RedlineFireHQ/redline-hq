import Link from "next/link";
import { redirect } from "next/navigation";
import PageLayout from "@/components/layout/PageLayout";
import LtfrLeaveTracker from "@/components/personnel/LtfrLeaveTracker";
import { getCurrentMember } from "@/lib/current-member";
import { canManagePersonnel } from "@/lib/member-permissions";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { LEWIS_TOWNSHIP_FIRE_DEPARTMENT_ID } from "@/lib/lewis-township";
export default async function LtfrLeaveTrackerPage(){
 const supabase=await createSupabaseServerClient();const currentMember=await getCurrentMember(supabase);
 if(!currentMember?.departmentId)redirect("/login");
 if(currentMember.departmentId!==LEWIS_TOWNSHIP_FIRE_DEPARTMENT_ID)redirect("/personnel");
 if(!await canManagePersonnel(supabase,currentMember.departmentId,currentMember.role))redirect("/");
 const {data,error}=await supabase.from("members").select("id,first_name,last_name").eq("department_id",LEWIS_TOWNSHIP_FIRE_DEPARTMENT_ID).order("last_name").order("first_name");
 if(error)throw new Error("Unable to load Lewis Township personnel.");
 const members=(data??[]).map(m=>({id:String(m.id),name:((m.first_name??"")+" "+(m.last_name??"")).trim()||"Unnamed Member"}));
 return <PageLayout environmentBackgroundUrl="/branding/images/Personnelpage.png"><Link href="/personnel" className="text-sm text-neutral-300 hover:text-white">← Personnel</Link><h1 className="mb-2 mt-3 text-3xl font-bold">LTFR Leave Tracker</h1><p className="mb-6 text-sm text-neutral-400">Lewis Township Fire and Rescue personnel leave records.</p><LtfrLeaveTracker members={members}/></PageLayout>;
}