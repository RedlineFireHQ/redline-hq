"use client";
import { useEffect,useState } from "react";
type Attachment={id:string;original_filename:string;file_size_bytes:number;created_at:string};
const button="rounded-lg border border-white/20 bg-neutral-900 px-3 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50";
export default function TestingSessionAttachments({kind,sessionId}:{kind:"scba-pack-flow"|"fire-hose";sessionId:string}) {
 const [items,setItems]=useState<Attachment[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const base=`/api/testing-sessions/${kind}/${sessionId}/attachments`;
 async function load(){const r=await fetch(base,{cache:"no-store"});const j=await r.json();if(!r.ok)throw new Error(j.error||"Unable to load attachments.");setItems(j.attachments||[]);}
 useEffect(()=>{void load().catch(e=>setError(e.message));},[base]);
 async function upload(file:File){
  setBusy(true);setError("");
  try{
   const slot=await fetch(base+"/uploads",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:file.name,type:file.type,size:file.size})});
   const s=await slot.json();if(!slot.ok)throw new Error(s.error||"Unable to prepare upload.");
   const {supabase}=await import("@/lib/supabase");
   const {error:storageError}=await supabase.storage.from(kind==="scba-pack-flow"?"scba-pack-flow-attachments":"fire-hose-testing-attachments").uploadToSignedUrl(s.path,s.token,file,{contentType:file.type});
   if(storageError)throw storageError;
   const saved=await fetch(base,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({path:s.path,name:file.name,type:file.type})});
   const result=await saved.json();if(!saved.ok)throw new Error(result.error||"Unable to save attachment record.");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"Upload failed.");}finally{setBusy(false);}
 }
 async function remove(id:string){if(!window.confirm("Remove this testing document?"))return;setBusy(true);setError("");try{const r=await fetch(base+"/"+id,{method:"DELETE"});const j=await r.json();if(!r.ok)throw new Error(j.error||"Unable to remove attachment.");await load();}catch(e){setError(e instanceof Error?e.message:"Unable to remove attachment.");}finally{setBusy(false);}}
 return <section className="space-y-3 rounded-xl border border-white/10 bg-[#202020] p-4">
  <div><h2 className="text-sm font-semibold text-white">Supporting Test Documents</h2><p className="mt-1 text-sm text-neutral-400">These documents belong to this saved session and the exact tested items listed above. They are not shared across other sessions. PDF or photo, maximum 15 MB each.</p></div>
  {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
  {items.length===0?<p className="text-sm text-neutral-400">No documents attached yet.</p>:<ul className="space-y-2">{items.map(file=><li key={file.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 p-3">
   <a className="break-all text-sm text-blue-300 underline" href={base+"/"+file.id} target="_blank" rel="noreferrer">{file.original_filename}</a>
   <div className="flex gap-3"><a className="text-xs text-blue-300 underline" href={base+"/"+file.id+"?download=1"}>Download</a><button className="text-xs text-red-300 underline" disabled={busy} onClick={()=>void remove(file.id)}>Remove</button></div>
  </li>)}</ul>}
  <label className="inline-flex cursor-pointer items-center"><span className={button}>{busy?"Working…":"Upload PDF or Photo"}</span><input className="sr-only" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/*" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);e.currentTarget.value="";}}/></label>
 </section>;
}
