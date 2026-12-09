import { attachmentJson, isAttachmentKind, testingSessionActor } from "@/lib/testing-session-attachments/access";
import { isUuid, validateDeclaredFiles } from "@/lib/pump-tests/attachments";

export async function POST(request: Request, context: { params: Promise<{kind:string;id:string}> }) {
 const {kind,id}=await context.params;
 if(!isAttachmentKind(kind)||!isUuid(id)) return attachmentJson({error:"Invalid testing session."},400);
 const actor=await testingSessionActor(kind,id);
 if(!actor) return attachmentJson({error:"Not authorized or session not found."},403);
 const body:unknown=await request.json().catch(()=>null);
 const validation=validateDeclaredFiles([body]);
 if(!validation.ok) return attachmentJson({error:validation.error},400);
 const file=validation.files[0];
 const path=`${actor.departmentId}/sessions/${id}/${crypto.randomUUID()}.${file.extension}`;
 const {data,error}=await actor.supabase.storage.from(actor.config.bucket).createSignedUploadUrl(path);
 if(error||!data?.token) return attachmentJson({error:error?.message||"Unable to prepare upload."},500);
 return attachmentJson({path,token:data.token});
}
