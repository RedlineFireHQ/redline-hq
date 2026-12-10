import { attachmentJson, isAttachmentKind, testingSessionActor } from "@/lib/testing-session-attachments/access";
import { contentTypesMatch, detectContentType, getPumpTestFileType, isUuid, PUMP_TEST_MAX_FILE_BYTES, resolveDeclaredContentType, sanitizeDisplayFileName } from "@/lib/pump-tests/attachments";

export async function GET(_request:Request,context:{params:Promise<{kind:string;id:string}>}) {
 const {kind,id}=await context.params;
 if(!isAttachmentKind(kind)||!isUuid(id)) return attachmentJson({error:"Invalid testing session."},400);
 const actor=await testingSessionActor(kind,id);
 if(!actor) return attachmentJson({error:"Not authorized or session not found."},403);
 const {data,error}=await actor.supabase.from(actor.config.attachmentTable).select("id,original_filename,content_type,file_size_bytes,created_at").eq("session_id",id).eq("department_id",actor.departmentId).order("created_at",{ascending:true});
 if(error) return attachmentJson({error:error.message},500);
 return attachmentJson({attachments:data??[]});
}
export async function POST(request:Request,context:{params:Promise<{kind:string;id:string}>}) {
 const {kind,id}=await context.params;
 if(!isAttachmentKind(kind)||!isUuid(id)) return attachmentJson({error:"Invalid testing session."},400);
 const actor=await testingSessionActor(kind,id);
 if(!actor) return attachmentJson({error:"Not authorized or session not found."},403);
 const body=await request.json().catch(()=>null) as {path?:unknown;name?:unknown;type?:unknown}|null;
 const path=typeof body?.path==="string"?body.path:"";
 const prefix=`${actor.departmentId}/sessions/${id}/`;
 const filename=path.startsWith(prefix)?path.slice(prefix.length):"";
 if(!/^[0-9a-f-]{36}\.(pdf|jpg|png|webp|heic|heif)$/.test(filename)) return attachmentJson({error:"Invalid upload location."},400);
 const name=typeof body?.name==="string"?body.name:"";
 const declared=resolveDeclaredContentType(name,typeof body?.type==="string"?body.type:"");
 const storage=actor.supabase.storage.from(actor.config.bucket);
 const prior=await actor.supabase.from(actor.config.attachmentTable).select("id").eq("session_id",id).eq("department_id",actor.departmentId).eq("storage_path",path).maybeSingle();
 if(prior.error) return attachmentJson({error:prior.error.message},500);
 if(prior.data) return attachmentJson({id:prior.data.id});
 const uploaded=await storage.download(path);
 if(uploaded.error||!uploaded.data) return attachmentJson({error:"Uploaded file not found."},400);
 const file=uploaded.data;
 if(file.size<1||file.size>PUMP_TEST_MAX_FILE_BYTES) return attachmentJson({error:"File must be between 1 byte and 15 MB."},400);
 const detected=detectContentType(new Uint8Array(await file.slice(0,16).arrayBuffer()));
 const type=detected?getPumpTestFileType(detected):null;
 if(!declared||!detected||!type||!contentTypesMatch(declared,detected)) return attachmentJson({error:"File contents must match an allowed PDF or image type."},400);
 const saved=await actor.supabase.from(actor.config.attachmentTable).insert({department_id:actor.departmentId,session_id:id,storage_path:path,original_filename:sanitizeDisplayFileName(name),content_type:detected,file_size_bytes:file.size}).select("id").single();
 if(saved.error||!saved.data) return attachmentJson({error:saved.error?.message||"Unable to register attachment."},500);
 return attachmentJson({id:saved.data.id});
}
