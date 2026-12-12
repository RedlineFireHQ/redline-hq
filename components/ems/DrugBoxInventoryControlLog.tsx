"use client";
import {useCallback,useEffect,useState} from "react";
type Person={id:string;first_name:string;last_name:string};
type Entry={id:string;unit_number:string;log_date:string;box_number:string;patient_name:string|null;cs_number:string|null;io_number:string|null;member_id:string;member_initials:string;witness_member_id:string;witness_initials:string;created_at:string};
const units=["114","115","116","117"];
const today=()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");};
export default function DrugBoxInventoryControlLog({mode}:{mode:"mobile"|"desktop"}) {
 const [people,setPeople]=useState<Person[]>([]),[entries,setEntries]=useState<Entry[]>([]),[me,setMe]=useState(""),[isAdmin,setIsAdmin]=useState(false),[previousEntry,setPreviousEntry]=useState<Entry|null>(null);
 const [unit,setUnit]=useState("114"),[date,setDate]=useState(today()),[box,setBox]=useState(""),[patient,setPatient]=useState(""),[cs,setCs]=useState(""),[io,setIo]=useState(""),[witness,setWitness]=useState("");
 const [filterUnit,setFilterUnit]=useState("114"),[from,setFrom]=useState(today().slice(0,8)+"01"),[to,setTo]=useState(today()),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const [editing,setEditing]=useState<Entry|null>(null),[editDate,setEditDate]=useState(""),[editUnit,setEditUnit]=useState("114"),[editBox,setEditBox]=useState(""),[editPatient,setEditPatient]=useState(""),[editCs,setEditCs]=useState(""),[editIo,setEditIo]=useState(""),[editMember,setEditMember]=useState(""),[editWitness,setEditWitness]=useState("");
 const load=useCallback(async()=>{setLoading(true);const p=new URLSearchParams({unit:filterUnit,from,to,currentUnit:unit});const r=await fetch("/api/red-oak-drug-box-log?"+p,{cache:"no-store"});const d=await r.json();if(!r.ok||!d.ok){setError(d.error||"Unable to load history");setLoading(false);return;}setEntries(d.entries);setPeople(d.members);setMe(d.currentMemberId);setIsAdmin(d.isAdmin===true);setPreviousEntry(d.previousEntry);setLoading(false);},[filterUnit,from,to,unit]);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- Fetch the server-backed history when filters change.
useEffect(()=>{void load();},[load]);
 const input="block box-border w-full min-w-0 max-w-full rounded-lg border border-neutral-700 bg-[#101010] px-3 py-3 text-white";
 const dateInput=input+" appearance-none";
 const label="mb-1 block text-xs font-bold uppercase tracking-wide text-neutral-400";
 const previous=previousEntry?.unit_number===unit?previousEntry:null;
 async function save(){setSaving(true);setError("");setMessage("");const r=await fetch("/api/red-oak-drug-box-log",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({unitNumber:unit,logDate:date,boxNumber:box,patientName:patient,csNumber:cs,ioNumber:io,memberId:me,witnessMemberId:witness})});const d=await r.json();if(!r.ok||!d.ok){setError(d.error||"Unable to save");setSaving(false);return;}setBox("");setPatient("");setCs("");setIo("");setWitness("");setMessage("Entry saved to the permanent history.");await load();setSaving(false);}
 function beginEdit(e:Entry){setEditing(e);setEditDate(e.log_date);setEditUnit(e.unit_number);setEditBox(e.box_number);setEditPatient(e.patient_name||"");setEditCs(e.cs_number||"");setEditIo(e.io_number||"");setEditMember(e.member_id);setEditWitness(e.witness_member_id);setError("");setMessage("");}
 async function updateEntry(){if(!editing)return;setSaving(true);setError("");const r=await fetch("/api/red-oak-drug-box-log",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({id:editing.id,logDate:editDate,unitNumber:editUnit,boxNumber:editBox,patientName:editPatient,csNumber:editCs,ioNumber:editIo,memberId:editMember,witnessMemberId:editWitness})});const d=await r.json();if(!r.ok||!d.ok){setError(d.error||"Unable to update entry");setSaving(false);return;}setEditing(null);setMessage("Log entry updated.");await load();setSaving(false);}
 async function deleteEntry(e:Entry){if(!window.confirm("Permanently delete this drug box log entry? This cannot be undone."))return;setSaving(true);setError("");const r=await fetch("/api/red-oak-drug-box-log",{method:"DELETE",headers:{"content-type":"application/json"},body:JSON.stringify({id:e.id})});const d=await r.json();if(!r.ok||!d.ok){setError(d.error||"Unable to delete entry");setSaving(false);return;}if(editing?.id===e.id)setEditing(null);setMessage("Log entry deleted.");await load();setSaving(false);}
 const name=(id:string)=>{const p=people.find(x=>x.id===id);return p?p.first_name+" "+p.last_name:"—";};
 return <main className={(mode==="mobile"?"mx-auto max-w-xl":"mx-auto max-w-7xl")+" space-y-5 text-white"}>
 <header className="print:hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#292929] to-[#111] p-5"><p className="text-xs font-black uppercase tracking-widest text-red-400">Red Oak Fire Department</p><h1 className="mt-2 text-2xl font-black">Drug Box Inventory Control Log</h1><p className="mt-1 text-sm text-neutral-400">Units 114, 115, 116 and 117 · Running history</p></header>
 <section className="print:hidden min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#1b1b1b] p-4"><h2 className="text-lg font-black">New Log Entry</h2>{previous&&<p className="my-3 rounded-lg bg-sky-950/30 p-3 text-sm text-sky-100">Most recent Unit {unit} entry: {new Date(previous.created_at).toLocaleString()} · Box # {previous.box_number}. Enter today&apos;s number manually.</p>}
 <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
 <label><span className={label}>Unit</span><select className={input} value={unit} onChange={e=>setUnit(e.target.value)}>{units.map(x=><option key={x}>{x}</option>)}</select></label>
 <label><span className={label}>Date</span><input className={dateInput} type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
 <label><span className={label}>Drug Box # *</span><input className={input} value={box} onChange={e=>setBox(e.target.value)} placeholder="Enter every time"/></label>
 <label><span className={label}>Patient Name (optional)</span><input className={input} value={patient} onChange={e=>setPatient(e.target.value)}/></label>
 <label><span className={label}>CS # (optional)</span><input className={input} value={cs} onChange={e=>setCs(e.target.value)}/></label>
 <label><span className={label}>IO # (optional)</span><input className={input} value={io} onChange={e=>setIo(e.target.value)}/></label>
 <label><span className={label}>Member completing log</span><input className={input+" opacity-80"} value={people.find(p=>p.id===me)?people.find(p=>p.id===me)!.first_name+" "+people.find(p=>p.id===me)!.last_name:"Signed-in member"} readOnly/><span className="text-xs text-neutral-500">Your initials are generated from your signed-in Red Oak personnel record.</span></label>
 <label><span className={label}>Witness</span><select className={input} value={witness} onChange={e=>setWitness(e.target.value)}><option value="">Select witness</option>{people.filter(p=>p.id!==me).map(p=><option key={p.id} value={p.id}>{p.first_name} {p.last_name}</option>)}</select></label></div>
 <button disabled={saving||!box.trim()||!me||!witness} onClick={()=>void save()} className="mt-4 min-h-12 w-full rounded-xl bg-red-600 px-5 py-3 font-black disabled:opacity-50">{saving?"Saving...":"Save Daily Log Entry"}</button>
 {error&&<p role="alert" className="mt-3 rounded bg-red-950 p-3 text-sm text-red-200">{error}</p>}{message&&<p className="mt-3 rounded bg-emerald-950 p-3 text-sm text-emerald-200">{message}</p>}</section>
 {editing&&isAdmin&&<section className="print:hidden rounded-2xl border border-red-500/40 bg-[#1b1b1b] p-4"><div className="flex items-center justify-between"><h3 className="text-lg font-black">Edit Drug Box Log Entry</h3><button type="button" onClick={()=>setEditing(null)} className="rounded-lg border border-white/20 px-3 py-2 text-sm font-bold">Cancel</button></div><div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2"><label><span className={label}>Date</span><input className={dateInput} type="date" value={editDate} onChange={e=>setEditDate(e.target.value)}/></label><label><span className={label}>Unit</span><select className={input} value={editUnit} onChange={e=>setEditUnit(e.target.value)}>{units.map(x=><option key={x}>{x}</option>)}</select></label><label><span className={label}>Drug Box #</span><input className={input} value={editBox} onChange={e=>setEditBox(e.target.value)}/></label><label><span className={label}>Patient Name</span><input className={input} value={editPatient} onChange={e=>setEditPatient(e.target.value)}/></label><label><span className={label}>CS #</span><input className={input} value={editCs} onChange={e=>setEditCs(e.target.value)}/></label><label><span className={label}>IO #</span><input className={input} value={editIo} onChange={e=>setEditIo(e.target.value)}/></label><label><span className={label}>Member</span><select className={input} value={editMember} onChange={e=>setEditMember(e.target.value)}>{people.map(p=><option key={p.id} value={p.id}>{p.first_name} {p.last_name}</option>)}</select></label><label><span className={label}>Witness</span><select className={input} value={editWitness} onChange={e=>setEditWitness(e.target.value)}>{people.filter(p=>p.id!==editMember).map(p=><option key={p.id} value={p.id}>{p.first_name} {p.last_name}</option>)}</select></label></div><button type="button" disabled={saving||!editBox.trim()||!editDate||!editMember||!editWitness||editMember===editWitness} onClick={()=>void updateEntry()} className="mt-4 min-h-11 w-full rounded-xl bg-red-600 px-4 py-2 font-black disabled:opacity-50">{saving?"Saving...":"Save Changes"}</button></section>}
 <section className="print:hidden min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#1b1b1b] p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-black">History & Hospital Report</h2><p className="text-sm text-neutral-400">Choose unit and date range, then print or save as PDF.</p></div><button onClick={()=>window.print()} className="rounded-lg bg-white px-4 py-2 font-bold text-black print:hidden">Print / Save PDF</button></div>
 <div className="mt-4 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3 print:hidden"><label><span className={label}>Unit</span><select className={input} value={filterUnit} onChange={e=>setFilterUnit(e.target.value)}><option value="all">All Units</option>{units.map(x=><option key={x}>{x}</option>)}</select></label><label><span className={label}>From</span><input className={dateInput} type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label><span className={label}>Through</span><input className={dateInput} type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
 <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[900px] border-collapse text-left text-sm"><thead><tr className="border-b border-white/20 text-xs uppercase text-neutral-400">{["Date / Time","Unit","Box #","Patient","CS #","IO #","Member initials","Witness initials"].map(x=><th key={x} className="p-2">{x}</th>)}{isAdmin&&<th className="p-2 text-right print:hidden">Actions</th>}</tr></thead><tbody>{entries.map(e=><tr key={e.id} className="border-b border-white/10"><td className="p-2 whitespace-nowrap">{new Date(e.log_date+"T12:00:00").toLocaleDateString()}<span className="block text-xs text-neutral-500">{new Date(e.created_at).toLocaleTimeString()}</span></td><td className="p-2">{e.unit_number}</td><td className="p-2 font-bold">{e.box_number}</td><td className="p-2">{e.patient_name||"—"}</td><td className="p-2">{e.cs_number||"—"}</td><td className="p-2">{e.io_number||"—"}</td><td className="p-2 font-bold">{e.member_initials}<span className="block text-xs font-normal text-neutral-400">{name(e.member_id)}</span></td><td className="p-2 font-bold">{e.witness_initials}<span className="block text-xs font-normal text-neutral-400">{name(e.witness_member_id)}</span></td>{isAdmin&&<td className="p-2 text-right print:hidden"><div className="inline-flex gap-2"><button type="button" onClick={()=>beginEdit(e)} className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-black text-black">Edit</button><button type="button" onClick={()=>void deleteEntry(e)} className="rounded-lg bg-red-700 px-3 py-2 text-xs font-black text-white">Delete</button></div></td>}</tr>)}</tbody></table>{loading?<p className="p-5 text-center text-neutral-400">Loading history…</p>:entries.length===0?<p className="p-5 text-center text-neutral-400">No entries in this date range.</p>:null}</div></section>
 <section className="drug-box-print-document hidden print:block">
   <h1>Red Oak Fire Department</h1>
   <h2>Drug Box Inventory Control Log</h2>
   <div className="drug-box-print-meta">
     <span><strong>Unit:</strong> {filterUnit === "all" ? "All Units" : filterUnit}</span>
     <span><strong>Reporting period:</strong> {from} through {to}</span>
     <span><strong>Records:</strong> {entries.length}</span>
     <span><strong>Generated:</strong> {new Date().toLocaleString()}</span>
   </div>
   <table>
     <thead><tr>{["Date","Time","Unit","Drug Box #","Patient","CS #","IO #","Member","Witness"].map(x=><th key={x}>{x}</th>)}</tr></thead>
     <tbody>{entries.map(e=><tr key={e.id}>
       <td>{new Date(e.log_date+"T12:00:00").toLocaleDateString()}</td>
       <td>{new Date(e.created_at).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})}</td>
       <td>{e.unit_number}</td><td>{e.box_number}</td><td>{e.patient_name||"—"}</td><td>{e.cs_number||"—"}</td><td>{e.io_number||"—"}</td>
       <td>{e.member_initials}{name(e.member_id)!=="—" ? " — "+name(e.member_id) : ""}</td>
       <td>{e.witness_initials}{name(e.witness_member_id)!=="—" ? " — "+name(e.witness_member_id) : ""}</td>
     </tr>)}</tbody>
   </table>
   {entries.length===0 ? <p>No entries in the selected date range.</p> : null}
 </section>
 <style jsx global>{`@media print {
   @page { size: landscape; margin: 0.45in; }
   body:has(.drug-box-print-document) { background:#fff!important; color:#111!important; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
   body:has(.drug-box-print-document) * { visibility:hidden!important; }
   body:has(.drug-box-print-document) *:has(.drug-box-print-document) { position:static!important; transform:none!important; filter:none!important; contain:none!important; }
   body:has(.drug-box-print-document) .drug-box-print-document,
   body:has(.drug-box-print-document) .drug-box-print-document * { visibility:visible!important; }
   body:has(.drug-box-print-document) .drug-box-print-document {
     display:block!important; position:absolute!important; top:0!important; left:0!important; right:auto!important;
     width:100%!important; max-width:none!important; min-width:0!important; box-sizing:border-box!important;
     margin:0!important; padding:0!important; background:#fff!important; color:#111!important;
     font-family:Arial,Helvetica,sans-serif!important; font-size:9pt!important;
   }
   body:has(.drug-box-print-document) .drug-box-print-document h1 { margin:0 0 3pt!important; font-size:18pt!important; font-weight:700!important; color:#111!important; }
   body:has(.drug-box-print-document) .drug-box-print-document h2 { margin:0 0 10pt!important; padding:0 0 7pt!important; border-bottom:2px solid #b91c1c!important; font-size:14pt!important; color:#111!important; }
   body:has(.drug-box-print-document) .drug-box-print-meta { display:flex!important; flex-wrap:wrap!important; gap:5pt 18pt!important; margin:0 0 10pt!important; font-size:8pt!important; color:#333!important; }
   body:has(.drug-box-print-document) .drug-box-print-document table { display:table!important; width:100%!important; max-width:100%!important; table-layout:auto!important; border-collapse:collapse!important; margin:8pt 0 0!important; font-size:8pt!important; }
   body:has(.drug-box-print-document) .drug-box-print-document thead { display:table-header-group!important; }
   body:has(.drug-box-print-document) .drug-box-print-document th { padding:5pt 4pt!important; border:1px solid #777!important; background:#eee!important; color:#111!important; text-align:left!important; vertical-align:top!important; font-size:8pt!important; white-space:normal!important; }
   body:has(.drug-box-print-document) .drug-box-print-document td { padding:4pt!important; border:1px solid #aaa!important; color:#222!important; text-align:left!important; vertical-align:top!important; font-size:8pt!important; line-height:1.25!important; white-space:normal!important; overflow-wrap:anywhere!important; }
   body:has(.drug-box-print-document) .drug-box-print-document tr { break-inside:avoid!important; page-break-inside:avoid!important; }
 }`}</style>
 </main>;
}