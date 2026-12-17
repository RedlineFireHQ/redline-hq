import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { getCurrentMember } from "@/lib/current-member";
import { canManageApparatus } from "@/lib/member-permissions";
export async function POST(request: NextRequest) {
 const supabase=await createSupabaseServerClient(); const member=await getCurrentMember(supabase);
 if(!member?.departmentId) return NextResponse.json({error:"Department membership required."},{status:401});
 if(!(await canManageApparatus(supabase,member.departmentId,member.role))) return NextResponse.json({error:"You do not have permission to manage apparatus assignments."},{status:403});
 const body=await request.json().catch(()=>null); const apparatusId=typeof body?.apparatusId==="string"?body.apparatusId:""; const memberId=typeof body?.memberId==="string"?body.memberId:""; const startDate=typeof body?.startDate==="string"?body.startDate:""; const endDate=typeof body?.endDate==="string"?body.endDate:""; const notes=typeof body?.notes==="string"?body.notes.trim():"";
 if(!apparatusId||!memberId||!/^\d{4}-\d{2}-\d{2}$/.test(startDate)||!/^\d{4}-\d{2}-\d{2}$/.test(endDate)||endDate<startDate) return NextResponse.json({error:"Choose an apparatus, firefighter, and valid date range."},{status:400});
 const [{data:unit},{data:person}]=await Promise.all([supabase.from("apparatus").select("id").eq("id",apparatusId).eq("department_id",member.departmentId).eq("lifecycle_status","active").maybeSingle(),supabase.from("members").select("id").eq("id",memberId).eq("department_id",member.departmentId).eq("active",true).maybeSingle()]);
 if(!unit||!person) return NextResponse.json({error:"The selected apparatus or firefighter is not active in this department."},{status:400});
 const {data:overlaps,error:overlapError}=await supabase.from("apparatus_check_assignments").select("id").eq("department_id",member.departmentId).eq("apparatus_id",apparatusId).lte("start_date",endDate).gte("end_date",startDate).limit(1);
 if(overlapError) return NextResponse.json({error:"Unable to check existing assignments."},{status:500});
 if(overlaps?.length) return NextResponse.json({error:"This apparatus already has an assignment during those dates. Adjust the dates or remove the existing assignment first."},{status:409});
 const {data,error}=await supabase.from("apparatus_check_assignments").insert({department_id:member.departmentId,apparatus_id:apparatusId,member_id:memberId,start_date:startDate,end_date:endDate,notes:notes||null,created_by:member.id}).select("id").single();
 if(error) return NextResponse.json({error:"Unable to save assignment: "+error.message},{status:500}); return NextResponse.json({success:true,id:data.id});
}
export async function DELETE(request:NextRequest) {
 const supabase=await createSupabaseServerClient(); const member=await getCurrentMember(supabase);
 if(!member?.departmentId) return NextResponse.json({error:"Department membership required."},{status:401});
 if(!(await canManageApparatus(supabase,member.departmentId,member.role))) return NextResponse.json({error:"You do not have permission to manage apparatus assignments."},{status:403});
 const id=request.nextUrl.searchParams.get("id"); if(!id) return NextResponse.json({error:"Assignment ID is required."},{status:400});
 const {error}=await supabase.from("apparatus_check_assignments").delete().eq("id",id).eq("department_id",member.departmentId);
 if(error) return NextResponse.json({error:"Unable to remove assignment."},{status:500}); return NextResponse.json({success:true});
}