import { attachmentJson, isAttachmentKind, testingSessionActor } from "@/lib/testing-session-attachments/access";
import { isUuid, PUMP_TEST_SIGNED_URL_SECONDS } from "@/lib/pump-tests/attachments";

async function find(kind:string,id:string,attachmentId:string) {
 if(!isAttachmentKind(kind)||!isUuid(id)||!isUuid(attachmentId)) return null;
 const actor=await testingSessionActor(kind,id);
 if(!actor) return null;
 const {data,error}=await actor.supabase.from(actor.config.attachmentTable).select("id,storage_path,original_filename").eq("id",attachmentId).eq("session_id",id).eq("department_id",actor.departmentId).maybeSingle();
 if(error) throw new Error(error.message);
 return data?{actor,data}:null;
}
export async function GET(request:Request,context:{params:Promise<{kind:string;id:string;attachmentId:string}>}) {
 const {kind,id,attachmentId}=await context.params;
 const found=await find(kind,id,attachmentId);
 if(!found) return attachmentJson({error:"Attachment not found."},404);
 const download=new URL(request.url).searchParams.get("download")==="1";
 const signed=await found.actor.supabase.storage.from(found.actor.config.bucket).createSignedUrl(found.data.storage_path,PUMP_TEST_SIGNED_URL_SECONDS,download?{download:found.data.original_filename}:undefined);
 if(signed.error||!signed.data?.signedUrl) return attachmentJson({error:signed.error?.message||"Unable to open attachment."},500);
 return new Response(null,{status:302,headers:{location:signed.data.signedUrl,"cache-control":"no-store"}});
}
export async function DELETE(_request:Request,context:{params:Promise<{kind:string;id:string;attachmentId:string}>}) {
 const {kind,id,attachmentId}=await context.params;
 const found=await find(kind,id,attachmentId);
 if(!found) return attachmentJson({error:"Attachment not found or not authorized."},404);
 const removed=await found.actor.supabase.storage.from(found.actor.config.bucket).remove([found.data.storage_path]);
 if(removed.error) return attachmentJson({error:removed.error.message},500);
 const deleted=await found.actor.supabase.from(found.actor.config.attachmentTable).delete().eq("id",attachmentId).eq("session_id",id).eq("department_id",found.actor.departmentId);
 if(deleted.error) return attachmentJson({error:deleted.error.message},500);
 return attachmentJson({ok:true});
}
