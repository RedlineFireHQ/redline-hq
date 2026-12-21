import Link from "next/link";
import PageLayout from "@/components/layout/PageLayout";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { getCurrentMember } from "@/lib/current-member";
import { canManageResponsibilityAssignments } from "@/lib/member-permissions";
import AssignmentsManager from "./AssignmentsManager";

export default async function AssignmentsPage() {
 const db=await createSupabaseServerClient(); const member=await getCurrentMember(db);
 if(!member?.departmentId) return <PageLayout><p className="text-neutral-300">Select a department to view assignments.</p></PageLayout>;
 const d=member.departmentId;
 const today=new Date().toLocaleDateString('en-CA',{timeZone:'America/Chicago'});
 const permission=await canManageResponsibilityAssignments(db,d,member.role);
 if(permission){
  const {data:expired}=await db.from('responsibility_assignment_groups').select('id').eq('department_id',d).is('archived_at',null).lt('end_date',today);
  if(expired?.length){const ids=expired.map(x=>x.id);await db.from('responsibility_assignment_groups').update({archived_at:new Date().toISOString(),archived_by:member.id}).in('id',ids).eq('department_id',d);await db.from('responsibility_assignment_audit').insert(ids.map(group_id=>({department_id:d,group_id,action:'archived',actor_member_id:member.id,details:{reason:'Assignment end date passed'}})));}
 }
 const [people,groups,assets,apparatus,peds,drugs,scba,ladders,monitors,ropes,hoses,misc]=await Promise.all([
  db.from("members").select("id,first_name,last_name").eq("department_id",d).eq("active",true).order("last_name"),
  db.from("responsibility_assignment_groups").select("id,title,start_date,end_date,notes,notify_members,created_at,archived_at").eq("department_id",d).order("start_date",{ascending:false}),
  db.from("responsibility_assignment_assets").select("id,group_id,asset_type,asset_id,asset_label").eq("department_id",d),
  db.from("apparatus").select("id,name").eq("department_id",d).eq("lifecycle_status","active").order("name"),
  db.from("pediatric_bags").select("id,display_name,bag_label").eq("department_id",d).eq("is_active",true).order("display_name"),
  db.from("drug_boxes").select("id,display_name,squad_number").eq("department_id",d).eq("is_active",true).order("display_name"),
  db.from("scba_packs").select("id,pack_number,manufacturer,model").eq("department_id",d).order("pack_number"),
  db.from("ground_ladders").select("id,ladder_number,ladder_type,ladder_length_ft").eq("department_id",d).order("ladder_number"),
  db.from("gas_monitors").select("id,monitor_number,manufacturer,model").eq("department_id",d).order("monitor_number"),
  db.from("rope_items").select("id,rope_name,rope_identifier").eq("department_id",d).order("rope_name"),
  db.from("fire_hose").select("id,inventory_number,hose_size,hose_length").eq("department_id",d).order("inventory_number"),
  db.from("misc_fire_equipment").select("id,equipment_name,asset_number").eq("department_id",d).order("equipment_name"),
 ]);
 const members=(people.data??[]).map(x=>({id:x.id,name:[x.first_name,x.last_name].filter(Boolean).join(" ")||"Unnamed member"}));
 const catalog=[
  ...(apparatus.data??[]).map(x=>({id:x.id,type:"apparatus",name:x.name||"Apparatus",category:"Apparatus"})),
  ...(peds.data??[]).map(x=>({id:x.id,type:"pediatric_bag",name:x.display_name||x.bag_label||"Pediatric bag",category:"Pediatric bags"})),
  ...(drugs.data??[]).map(x=>({id:x.id,type:"drug_box",name:x.display_name||x.squad_number||"Drug box",category:"Drug boxes"})),
  ...(scba.data??[]).map(x=>({id:x.id,type:"scba_pack",name:[x.pack_number,x.manufacturer,x.model].filter(Boolean).join(" · "),category:"SCBA packs"})),
  ...(ladders.data??[]).map(x=>({id:x.id,type:"ground_ladder",name:[x.ladder_number,x.ladder_type,x.ladder_length_ft?x.ladder_length_ft+" ft":""].filter(Boolean).join(" · "),category:"Ground ladders"})),
  ...(monitors.data??[]).map(x=>({id:x.id,type:"gas_monitor",name:[x.monitor_number,x.manufacturer,x.model].filter(Boolean).join(" · "),category:"Gas monitors"})),
  ...(ropes.data??[]).map(x=>({id:x.id,type:"rope",name:x.rope_name||x.rope_identifier||"Rope",category:"Rope"})),
  ...(hoses.data??[]).map(x=>({id:x.id,type:"fire_hose",name:[x.inventory_number,x.hose_size?x.hose_size+' in':"",x.hose_length?x.hose_length+' ft':""].filter(Boolean).join(" · "),category:"Fire hose"})),
  ...(misc.data??[]).map(x=>({id:x.id,type:"misc_equipment",name:[x.equipment_name,x.asset_number].filter(Boolean).join(" · "),category:"Other equipment"}))
 ];
 const memberRows=await db.from("responsibility_assignment_members").select("group_id,member_id").eq("department_id",d);
 const assignments=(groups.data??[]).map(g=>({...g,members:(memberRows.data??[]).filter(x=>x.group_id===g.id).map(x=>members.find(m=>m.id===x.member_id)?.name??"Member"),memberIds:(memberRows.data??[]).filter(x=>x.group_id===g.id).map(x=>x.member_id),assets:(assets.data??[]).filter(x=>x.group_id===g.id)}));
 const error=[people,groups,assets,apparatus,peds,drugs,scba,ladders,monitors,ropes,hoses,misc,memberRows].some(x=>x.error);
 return <PageLayout environmentBackgroundUrl="/branding/images/apparatuspageimage.png"><div className="mb-6 flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.25em] text-red-500">Department Operations</p><h1 className="mt-2 text-3xl font-bold text-white">Equipment and Asset Assignments</h1><p className="mt-2 text-neutral-400">Manage which firefighters are assigned to department equipment and assets.</p></div><Link href="/apparatus" className="rounded-lg border border-white/15 px-4 py-2 text-sm text-white">Back to Apparatus</Link></div>{error?<p className="rounded-xl border border-red-500/30 p-4 text-red-300">Unable to load all assignment information. Refresh or contact support.</p>:<AssignmentsManager members={members} catalog={catalog} assignments={assignments} canManage={permission} isAdmin={String(member.role).toLowerCase()==="administrator"}/>}</PageLayout>;
}