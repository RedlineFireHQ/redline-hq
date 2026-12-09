"use client";
import { supabase } from "@/lib/supabase";
export async function uploadTestingSessionFiles(kind: "scba-pack-flow" | "fire-hose", sessionId: string, files: File[]): Promise<void> {
 const base = `/api/testing-sessions/${kind}/${sessionId}/attachments`;
 const bucket = kind === "scba-pack-flow" ? "scba-pack-flow-attachments" : "fire-hose-testing-attachments";
 for (const file of files) {
  const slotResponse = await fetch(`${base}/uploads`, { method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({name:file.name,type:file.type,size:file.size}) });
  const slot = await slotResponse.json();
  if (!slotResponse.ok) throw new Error(slot.error || `Unable to prepare upload for ${file.name}.`);
  const {error:uploadError} = await supabase.storage.from(bucket).uploadToSignedUrl(slot.path,slot.token,file,{contentType:file.type});
  if (uploadError) throw new Error(`Upload failed for ${file.name}: ${uploadError.message}`);
  const savedResponse = await fetch(base,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({path:slot.path,name:file.name,type:file.type})});
  const saved = await savedResponse.json();
  if (!savedResponse.ok) throw new Error(saved.error || `Unable to attach ${file.name} to the testing session.`);
 }
}
