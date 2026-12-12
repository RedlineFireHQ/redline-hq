import { getCurrentMember } from "@/lib/current-member";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
const DEPT = "82f50d14-216a-4dd1-80f4-58459dc97b97";
const UNITS = ["114", "115", "116", "117"];
const initials = (first: string, last: string) => ((first.trim()[0] || "") + (last.trim()[0] || "")).toUpperCase();
async function ctx() {
  const supabase = await createSupabaseServerClient();
  const member = await getCurrentMember(supabase);
  if (!member?.departmentId) return { response: Response.json({ok:false,error:"Unauthorized"},{status:401}) } as const;
  if (member.departmentId !== DEPT) return { response: Response.json({ok:false,error:"Not enabled for this department."},{status:404}) } as const;
  return {supabase,member} as const;
}
export async function GET(request: Request) {
  const c = await ctx(); if ("response" in c) return c.response;
  const u = new URL(request.url), unit = u.searchParams.get("unit") || "all", currentUnit = u.searchParams.get("currentUnit") || "114";
  let q = c.supabase.from("drug_box_inventory_control_logs").select("*").eq("department_id",DEPT).order("log_date",{ascending:false}).order("created_at",{ascending:false});
  if (unit !== "all") { if (!UNITS.includes(unit)) return Response.json({ok:false,error:"Invalid unit."},{status:400}); q=q.eq("unit_number",unit); }
  const from=u.searchParams.get("from"), to=u.searchParams.get("to");
  if(from) q=q.gte("log_date",from); if(to) q=q.lte("log_date",to);
  const [logs,people,previous]=await Promise.all([q,c.supabase.from("members").select("id,first_name,last_name").eq("department_id",DEPT).eq("active",true),c.supabase.from("drug_box_inventory_control_logs").select("*").eq("department_id",DEPT).eq("unit_number",UNITS.includes(currentUnit)?currentUnit:"114").order("created_at",{ascending:false}).limit(1).maybeSingle()]);
  if(logs.error||people.error) return Response.json({ok:false,error:logs.error?.message||people.error?.message},{status:400});
  return Response.json({ok:true,entries:logs.data||[],members:people.data||[],currentMemberId:c.member.id,isAdmin:c.member.role==="administrator",previousEntry:previous.data||null});
}
export async function POST(request: Request) {
  const c=await ctx(); if("response" in c) return c.response;
  const b=await request.json().catch(()=>null) as Record<string,unknown>|null;
  if(!b) return Response.json({ok:false,error:"Invalid request."},{status:400});
  const unit=String(b.unitNumber||""), box=String(b.boxNumber||"").trim(), date=String(b.logDate||"");
  const memberId=String(b.memberId||""), witnessId=String(b.witnessMemberId||"");
  if(!UNITS.includes(unit)||!box||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!memberId||memberId!==c.member.id||!witnessId||memberId===witnessId)
    return Response.json({ok:false,error:"Enter the date, unit, drug box number, member and a different witness."},{status:400});
  const {data:people,error:pe}=await c.supabase.from("members").select("id,first_name,last_name").eq("department_id",DEPT).eq("active",true).in("id",[memberId,witnessId]);
  if(pe||!people||people.length!==2) return Response.json({ok:false,error:"Both people must be active Red Oak personnel."},{status:400});
  const m=people.find(x=>x.id===memberId)!, w=people.find(x=>x.id===witnessId)!;
  const {data,error}=await c.supabase.from("drug_box_inventory_control_logs").insert({
    department_id:DEPT,unit_number:unit,log_date:date,box_number:box,
    patient_name:String(b.patientName||"").trim()||null,cs_number:String(b.csNumber||"").trim()||null,io_number:String(b.ioNumber||"").trim()||null,
    member_id:memberId,member_initials:initials(m.first_name,m.last_name),witness_member_id:witnessId,witness_initials:initials(w.first_name,w.last_name),created_by_member_id:c.member.id
  }).select("*").single();
  if(error||!data) return Response.json({ok:false,error:error?.message||"Unable to save."},{status:400});
  return Response.json({ok:true,entry:data});
}
export async function PATCH(request: Request) {
  const c=await ctx(); if("response" in c) return c.response;
  if(c.member.role!=="administrator") return Response.json({ok:false,error:"Administrator access required."},{status:403});
  const b=await request.json().catch(()=>null) as Record<string,unknown>|null;
  if(!b) return Response.json({ok:false,error:"Invalid request."},{status:400});
  const id=String(b.id||""),unit=String(b.unitNumber||""),box=String(b.boxNumber||"").trim(),date=String(b.logDate||"");
  const memberId=String(b.memberId||""),witnessId=String(b.witnessMemberId||"");
  if(!id||!UNITS.includes(unit)||!box||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!memberId||!witnessId||memberId===witnessId)
    return Response.json({ok:false,error:"Enter valid log details and two different members."},{status:400});
  const {data:people,error:pe}=await c.supabase.from("members").select("id,first_name,last_name").eq("department_id",DEPT).eq("active",true).in("id",[memberId,witnessId]);
  if(pe||!people||people.length!==2) return Response.json({ok:false,error:"Both people must be active Red Oak personnel."},{status:400});
  const m=people.find(x=>x.id===memberId)!,w=people.find(x=>x.id===witnessId)!;
  // RLS intentionally grants members read/insert only. Admin authorization is checked above;
  // use the server-only service client for this tightly department-scoped update.
  const admin = createSupabaseAdminClient();
  const {data,error}=await admin.from("drug_box_inventory_control_logs").update({
    unit_number:unit,log_date:date,box_number:box,patient_name:String(b.patientName||"").trim()||null,
    cs_number:String(b.csNumber||"").trim()||null,io_number:String(b.ioNumber||"").trim()||null,
    member_id:memberId,member_initials:initials(m.first_name,m.last_name),witness_member_id:witnessId,
    witness_initials:initials(w.first_name,w.last_name)
  }).eq("id",id).eq("department_id",DEPT).select("id").maybeSingle();
  if(error||!data) return Response.json({ok:false,error:error?.message||"Entry not found."},{status:400});
  return Response.json({ok:true});
}
export async function DELETE(request: Request) {
  const c=await ctx(); if("response" in c) return c.response;
  if(c.member.role!=="administrator") return Response.json({ok:false,error:"Administrator access required."},{status:403});
  const b=await request.json().catch(()=>null) as Record<string,unknown>|null;
  const id=String(b?.id||"");
  if(!id) return Response.json({ok:false,error:"Entry ID is required."},{status:400});
  // Keep delete behind the authenticated administrator check and tenant scope.
  const admin = createSupabaseAdminClient();
  const {data,error}=await admin.from("drug_box_inventory_control_logs").delete().eq("id",id).eq("department_id",DEPT).select("id").maybeSingle();
  if(error||!data) return Response.json({ok:false,error:error?.message||"Entry not found."},{status:400});
  return Response.json({ok:true});
}
