import {NextRequest,NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase-server";
import {getCurrentMember} from "@/lib/current-member";
import {canManageResponsibilityAssignments} from "@/lib/member-permissions";
import {Resend} from "resend";
const escapeHtml=(value:string)=>value.replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]??ch));
const SOURCES:Record<string,{table:string;label:(r:any)=>string}>={
 apparatus:{table:"apparatus",label:r=>r.name||"Apparatus"},
 pediatric_bag:{table:"pediatric_bags",label:r=>r.display_name||r.bag_label||"Pediatric bag"},
 drug_box:{table:"drug_boxes",label:r=>r.display_name||r.squad_number||"Drug box"},
 scba_pack:{table:"scba_packs",label:r=>[r.pack_number,r.manufacturer,r.model].filter(Boolean).join(" ")},
 ground_ladder:{table:"ground_ladders",label:r=>[r.ladder_number,r.ladder_type].filter(Boolean).join(" ")},
 gas_monitor:{table:"gas_monitors",label:r=>[r.monitor_number,r.manufacturer,r.model].filter(Boolean).join(" ")},
 rope:{table:"rope_items",label:r=>r.rope_name||r.rope_identifier||"Rope"},
 fire_hose:{table:"fire_hose",label:r=>r.inventory_number||"Fire hose"},
 misc_equipment:{table:"misc_fire_equipment",label:r=>[r.equipment_name,r.asset_number].filter(Boolean).join(" ")}
};
export async function POST(req:NextRequest){
 const db=await createSupabaseServerClient();const member=await getCurrentMember(db);
 if(!member?.departmentId)return NextResponse.json({error:"Department membership required."},{status:401});
 if(!(await canManageResponsibilityAssignments(db,member.departmentId,member.role)))return NextResponse.json({error:"You do not have permission to create assignments."},{status:403});
 const b=await req.json().catch(()=>null);const memberIds:string[]=Array.isArray(b?.memberIds)?Array.from(new Set<string>(b.memberIds.filter((x:unknown):x is string=>typeof x==="string"))):[];const assets: Array<{type:string;id:string}>=Array.isArray(b?.assets)?b.assets:[];
 const startDate=typeof b?.startDate==="string"?b.startDate:"",endDate=typeof b?.endDate==="string"?b.endDate:"";
 if(!memberIds.length||!assets.length||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(startDate)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(endDate)||endDate<startDate)return NextResponse.json({error:"Select at least one firefighter, one asset, and a valid date range."},{status:400});
 const {data:validMembers,error:memberError}=await db.from("members").select("id").eq("department_id",member.departmentId).eq("active",true).in("id",memberIds);
 if(memberError||validMembers?.length!==memberIds.length)return NextResponse.json({error:"One or more selected firefighters are not active in this department."},{status:400});
 const assetRows: Array<{asset_type:string;asset_id:string;asset_label:string}>=[];for(const a of assets){const source=SOURCES[a?.type];if(!source||typeof a?.id!=="string")return NextResponse.json({error:"An equipment selection is invalid."},{status:400});const {data,error}=await db.from(source.table).select("*").eq("id",a.id).eq("department_id",member.departmentId).maybeSingle();if(error||!data)return NextResponse.json({error:"One or more selected assets could not be found in this department."},{status:400});assetRows.push({asset_type:a.type,asset_id:a.id,asset_label:source.label(data)||source.table});}
 const {data:group,error:groupError}=await db.from("responsibility_assignment_groups").insert({department_id:member.departmentId,title:typeof b.title==="string"&&b.title.trim()?b.title.trim():"Equipment responsibilities",start_date:startDate,end_date:endDate,notes:typeof b.notes==="string"?b.notes.trim()||null:null,notify_members:true,created_by:member.id}).select("id").single();
 if(groupError||!group)return NextResponse.json({error:"Unable to create assignment group."},{status:500});
 const [mInsert,aInsert]=await Promise.all([
  db.from("responsibility_assignment_members").insert(memberIds.map((id:string)=>({group_id:group.id,department_id:member.departmentId,member_id:id}))),
  db.from("responsibility_assignment_assets").insert(assetRows.map(a=>({...a,group_id:group.id,department_id:member.departmentId})))
 ]);
 if(mInsert.error||aInsert.error){await db.from("responsibility_assignment_groups").delete().eq("id",group.id).eq("department_id",member.departmentId);return NextResponse.json({error:"Assignment could not be saved completely. No partial assignment was kept."},{status:500});}
 const {error:auditCreateError}=await db.from("responsibility_assignment_audit").insert({department_id:member.departmentId,group_id:group.id,action:"created",actor_member_id:member.id,details:{title:typeof b.title==="string"?b.title.trim():"Equipment responsibilities",startDate,endDate,memberIds,assets:assetRows}});
 if(auditCreateError){await db.from("responsibility_assignment_groups").delete().eq("id",group.id).eq("department_id",member.departmentId);return NextResponse.json({error:"Unable to record assignment history. The assignment was not kept."},{status:500});}
 const notifications=memberIds.map((id:string)=>({department_id:member.departmentId,member_id:id,type:"equipment_assignment",title:"New equipment responsibility assignment",body:"You have been assigned responsibility for "+assetRows.map(x=>x.asset_label).join(", ")+". Dates: "+startDate+" through "+endDate+".",href:"/apparatus/assignments"}));
 const {data:notificationCount,error:notificationError}=await db.rpc("create_responsibility_assignment_notifications",{p_group_id:group.id});
 if(notificationError||notificationCount!==memberIds.length){
  console.error("[assignments] In-app notification creation failed", {groupId:group.id,expected:memberIds.length,created:notificationCount??null,error:notificationError?.message??null});
  return NextResponse.json({success:true,id:group.id,notificationWarning:"Assignment saved, but in-app notifications could not be created. Please contact an administrator before relying on this assignment."});
 }
 let emailStatus:"not_requested"|"sent"|"not_configured"|"failed"="not_requested";
 if(b.sendEmail===true){
  const sender=process.env.DEMO_REQUEST_SENDER;const apiKey=process.env.RESEND_API_KEY;
  if(!sender||!apiKey){emailStatus="not_configured";}
  else{
   try{
    const resend=new Resend(apiKey);
    const {data:recipients,error:recipientError}=await db.from("members").select("id,first_name,last_name,email").eq("department_id",member.departmentId).eq("active",true).in("id",memberIds);
    if(recipientError)throw recipientError;
    const departmentResult=await db.from("departments").select("name").eq("id",member.departmentId).single();
    const departmentName=departmentResult.data?.name||"Your department";
    const subject="Redline HQ - New equipment responsibility assignment";
    const assetsText=assetRows.map(x=>x.asset_label).join(", ");
    // Email only the personnel explicitly selected for this assignment.
    // Keep this allow-list check even though the database query is also scoped by memberIds.
    const selectedMemberIds=new Set(memberIds);
    const validRecipients=(recipients??[]).filter(x=>selectedMemberIds.has(x.id)&&typeof x.email==="string"&&x.email.includes("@"));
    if(validRecipients.length===0){emailStatus="failed";}
    else{
     const results=await Promise.all(validRecipients.map(x=>resend.emails.send({from:sender,to:x.email,subject,text:`Hello ${x.first_name},\n\nYou have been assigned responsibility for ${assetsText}.\nDepartment: ${departmentName}\nDates: ${startDate} through ${endDate}\n\nOpen Redline HQ: https://redlinefirehq.com/apparatus/assignments`,html:"<p>Hello "+escapeHtml(String(x.first_name||""))+",</p><p>You have been assigned responsibility for <strong>"+escapeHtml(assetsText)+"</strong>.</p><p>Department: "+escapeHtml(departmentName)+"<br>Dates: "+startDate+" through "+endDate+"</p><p><a href='https://redlinefirehq.com/apparatus/assignments'>Open Redline HQ</a></p>"},{idempotencyKey:"equipment-assignment-"+group.id+"-"+x.id})));
     emailStatus=results.every(x=>!x.error&&!!x.data?.id)?"sent":"failed";
    }
   }catch{emailStatus="failed";}
  }
 }
 return NextResponse.json({success:true,id:group.id,emailStatus});
}


export async function PUT(req:NextRequest){
 const db=await createSupabaseServerClient();const member=await getCurrentMember(db);
 if(!member?.departmentId)return NextResponse.json({error:"Department membership required."},{status:401});
 if(!(await canManageResponsibilityAssignments(db,member.departmentId,member.role)))return NextResponse.json({error:"You do not have permission to edit assignments."},{status:403});
 const b=await req.json().catch(()=>null);const id=typeof b?.id==="string"?b.id:"";
 const memberIds:string[]=Array.isArray(b?.memberIds)?Array.from(new Set<string>(b.memberIds.filter((x:unknown):x is string=>typeof x==="string"))):[];
 const assets:Array<{type:string;id:string}>=Array.isArray(b?.assets)?b.assets:[];
 const startDate=typeof b?.startDate==="string"?b.startDate:"",endDate=typeof b?.endDate==="string"?b.endDate:"";
 if(!id||!memberIds.length||!assets.length||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(startDate)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(endDate)||endDate<startDate)return NextResponse.json({error:"Enter a valid assignment, firefighters, equipment and date range."},{status:400});
 const {data:group}=await db.from("responsibility_assignment_groups").select("id,archived_at").eq("id",id).eq("department_id",member.departmentId).maybeSingle();
 if(!group)return NextResponse.json({error:"Assignment not found."},{status:404});
 if(group.archived_at)return NextResponse.json({error:"Archived assignments cannot be edited. Restore it first."},{status:400});
 const {data:validMembers,error:memberError}=await db.from("members").select("id").eq("department_id",member.departmentId).eq("active",true).in("id",memberIds);
 if(memberError||validMembers?.length!==memberIds.length)return NextResponse.json({error:"One or more selected firefighters are not active in this department."},{status:400});
 const rows:Array<{asset_type:string;asset_id:string;asset_label:string}>=[];
 for(const a of assets){const source=SOURCES[a?.type];if(!source||typeof a?.id!=="string")return NextResponse.json({error:"Invalid equipment selection."},{status:400});const {data,error}=await db.from(source.table).select("*").eq("id",a.id).eq("department_id",member.departmentId).maybeSingle();if(error||!data)return NextResponse.json({error:"An equipment item could not be found in this department."},{status:400});rows.push({asset_type:a.type,asset_id:a.id,asset_label:source.label(data)||source.table});}
 const {error:updateError}=await db.from("responsibility_assignment_groups").update({title:typeof b.title==="string"&&b.title.trim()?b.title.trim():"Equipment responsibilities",start_date:startDate,end_date:endDate,notes:typeof b.notes==="string"?b.notes.trim()||null:null}).eq("id",id).eq("department_id",member.departmentId);
 if(updateError)return NextResponse.json({error:"Unable to update assignment."},{status:500});
 const {error:md}=await db.from("responsibility_assignment_members").delete().eq("group_id",id).eq("department_id",member.departmentId);
 const {error:ad}=await db.from("responsibility_assignment_assets").delete().eq("group_id",id).eq("department_id",member.departmentId);
 if(md||ad)return NextResponse.json({error:"Unable to replace assignment links."},{status:500});
 const [mi,ai]=await Promise.all([db.from("responsibility_assignment_members").insert(memberIds.map(member_id=>({group_id:id,department_id:member.departmentId,member_id}))),db.from("responsibility_assignment_assets").insert(rows.map(a=>({...a,group_id:id,department_id:member.departmentId})))]);
 if(mi.error||ai.error)return NextResponse.json({error:"Unable to save all assignment changes."},{status:500});
 const {error:auditError}=await db.from("responsibility_assignment_audit").insert({department_id:member.departmentId,group_id:id,action:"edited",actor_member_id:member.id,details:{title:b.title,startDate,endDate,memberIds,assets:rows}});
 if(auditError)return NextResponse.json({success:true,auditWarning:"Assignment updated, but its audit record could not be saved."});
 return NextResponse.json({success:true});
}

export async function PATCH(req:NextRequest){
 const db=await createSupabaseServerClient();const member=await getCurrentMember(db);
 if(!member?.departmentId)return NextResponse.json({error:"Department membership required."},{status:401});
 if(!(await canManageResponsibilityAssignments(db,member.departmentId,member.role)))return NextResponse.json({error:"You do not have permission to archive assignments."},{status:403});
 const b=await req.json().catch(()=>null);const id=typeof b?.id==="string"?b.id:"";
 if(!id)return NextResponse.json({error:"Assignment ID required."},{status:400});
 const {data:existing,error:readError}=await db.from("responsibility_assignment_groups").select("id").eq("id",id).eq("department_id",member.departmentId).maybeSingle();
 if(readError||!existing)return NextResponse.json({error:"Assignment not found."},{status:404});
 const {error}=await db.from("responsibility_assignment_groups").update({archived_at:new Date().toISOString(),archived_by:member.id}).eq("id",id).eq("department_id",member.departmentId);
 if(error)return NextResponse.json({error:"Unable to archive assignment."},{status:500});
 const {error:auditError}=await db.from("responsibility_assignment_audit").insert({department_id:member.departmentId,group_id:id,action:"archived",actor_member_id:member.id,details:{}});
 if(auditError)return NextResponse.json({success:true,auditWarning:"Assignment archived, but its audit record could not be saved."});
 return NextResponse.json({success:true});
}

export async function DELETE(req:NextRequest){
 const db=await createSupabaseServerClient();const member=await getCurrentMember(db);
 if(!member?.departmentId)return NextResponse.json({error:"Department membership required."},{status:401});
 if(String(member.role).toLowerCase()!=="administrator")return NextResponse.json({error:"Only department administrators can permanently delete assignments."},{status:403});
 const id=req.nextUrl.searchParams.get("id");if(!id)return NextResponse.json({error:"Assignment ID required."},{status:400});
 const {data:existing,error:readError}=await db.from("responsibility_assignment_groups").select("id,title,start_date,end_date,notes").eq("id",id).eq("department_id",member.departmentId).maybeSingle();
 if(readError||!existing)return NextResponse.json({error:"Assignment not found."},{status:404});
 const {data:assignedMembers}=await db.from("responsibility_assignment_members").select("member_id").eq("group_id",id).eq("department_id",member.departmentId);
 const {data:assignedAssets}=await db.from("responsibility_assignment_assets").select("asset_type,asset_id,asset_label").eq("group_id",id).eq("department_id",member.departmentId);
 const {error:auditError}=await db.from("responsibility_assignment_audit").insert({department_id:member.departmentId,group_id:null,action:"deleted",actor_member_id:member.id,details:{assignmentId:id,...existing,members:assignedMembers??[],assets:assignedAssets??[]}});
 if(auditError)return NextResponse.json({error:"Unable to record the deletion audit. Assignment was not deleted."},{status:500});
 const {error}=await db.from("responsibility_assignment_groups").delete().eq("id",id).eq("department_id",member.departmentId);
 if(error)return NextResponse.json({error:"Unable to remove assignment."},{status:500});return NextResponse.json({success:true});
}