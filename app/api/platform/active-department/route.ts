import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
export const dynamic = "force-dynamic";
export const revalidate = 0;
export async function POST(request: NextRequest) {
 const origin=request.headers.get("origin");
 if(!origin||origin!==request.nextUrl.origin)return NextResponse.json({ok:false,error:"Invalid request origin."},{status:403});
 const body=await request.json().catch(()=>null);
 const departmentId=typeof body?.departmentId==="string"?body.departmentId:"";
 if(!departmentId)return NextResponse.json({ok:false,error:"Choose a department."},{status:400});
 const supabase=await createSupabaseServerClient();
 const {data:{user},error:authError}=await supabase.auth.getUser();
 if(authError||!user?.id)return NextResponse.json({ok:false,error:"Not authenticated."},{status:401});
 const {data:isAdmin,error:adminError}=await supabase.rpc("is_platform_admin");
 if(adminError||isAdmin!==true)return NextResponse.json({ok:false,error:"Redline HQ IT administrator access is required."},{status:403});
 const admin=createSupabaseAdminClient();
 const {data:department,error:departmentError}=await admin.from("departments").select("id").eq("id",departmentId).maybeSingle();
 if(departmentError||!department?.id)return NextResponse.json({ok:false,error:"Department not found."},{status:404});
 // The IT account has exactly one hidden department membership at a time.
 const {data:owners,error:ownerError}=await admin.from("members").select("id,created_at")
   .eq("auth_user_id",user.id).eq("is_platform_owner",true).order("created_at",{ascending:true});
 if(ownerError)return NextResponse.json({ok:false,error:"Unable to verify IT department access."},{status:500});
 const keep=owners?.[0];
 if(keep?.id){
   const {error:updateError}=await admin.from("members").update({
     department_id:departmentId,first_name:"Redline HQ",last_name:"IT Admin",
     email:"it@redlinefirehq.com",role:"Administrator",active:true,is_platform_owner:true
   }).eq("id",keep.id).eq("auth_user_id",user.id);
   if(updateError)return NextResponse.json({ok:false,error:"Unable to open department context."},{status:500});
   const extraIds=(owners??[]).slice(1).map(row=>row.id).filter(Boolean);
   if(extraIds.length){
     const {error:deleteError}=await admin.from("members").delete().in("id",extraIds).eq("auth_user_id",user.id).eq("is_platform_owner",true);
     if(deleteError)return NextResponse.json({ok:false,error:"Unable to clear previous IT department context."},{status:500});
   }
 }else{
   const {error:insertError}=await admin.from("members").insert({
     department_id:departmentId,first_name:"Redline HQ",last_name:"IT Admin",
     email:"it@redlinefirehq.com",role:"Administrator",active:true,
     auth_user_id:user.id,is_platform_owner:true
   });
   if(insertError)return NextResponse.json({ok:false,error:"Unable to create IT department context."},{status:500});
 }
 const {error:staleLinksError}=await admin.from("auth_user_department_memberships")
   .delete().eq("auth_user_id",user.id).neq("department_id",departmentId);
 if(staleLinksError)return NextResponse.json({ok:false,error:"Unable to finalize department access."},{status:500});
 const cookieStore=await cookies();
 cookieStore.set("redline_active_department_id",departmentId,{
   httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",
   path:"/",maxAge:60*60*24*30
 });
 return NextResponse.json({ok:true,departmentId});
}