"use client";

import { useCallback, useEffect, useState } from "react";

type Person = { id: string; first_name: string; last_name: string };
type Entry = {
  id: string;
  unit_number: string;
  log_date: string;
  box_number: string;
  patient_name: string | null;
  cs_number: string | null;
  io_number: string | null;
  member_id: string;
  member_initials: string;
  witness_member_id: string;
  witness_initials: string;
  created_at: string;
};

const today = () => {
  const date = new Date();
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
};

export default function DrugBoxInventoryControlLog({ mode }: { mode: "mobile" | "desktop" }) {
  const [people, setPeople] = useState<Person[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [units, setUnits] = useState<string[]>([]);
  const [me, setMe] = useState("");
  const [previousEntry, setPreviousEntry] = useState<Entry | null>(null);
  const [unit, setUnit] = useState("");
  const [date, setDate] = useState(today());
  const [box, setBox] = useState("");
  const [patient, setPatient] = useState("");
  const [cs, setCs] = useState("");
  const [io, setIo] = useState("");
  const [witness, setWitness] = useState("");
  const [filterUnit, setFilterUnit] = useState("all");
  const [from, setFrom] = useState(today().slice(0, 8) + "01");
  const [to, setTo] = useState(today());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ unit: filterUnit, from, to, currentUnit: unit });
    const response = await fetch("/api/red-oak-drug-box-log?" + params, { cache: "no-store" });
    const data = await response.json();
    if (!response.ok || !data.ok) {
      setError(data.error || "Unable to load history");
      setLoading(false);
      return;
    }
    setEntries(data.entries || []);
    setPeople(data.members || []);
    setUnits(data.units || []);
    setMe(data.currentMemberId || "");
    setPreviousEntry(data.previousEntry || null);
    if (!unit && data.units?.length) setUnit(data.units[0]);
    setLoading(false);
  }, [filterUnit, from, to, unit]);

  useEffect(() => { void load(); }, [load]);

  const input = "block box-border w-full min-w-0 max-w-full rounded-lg border border-neutral-700 bg-[#101010] px-3 py-3 text-white";
  const dateInput = input + " appearance-none";
  const label = "mb-1 block text-xs font-bold uppercase tracking-wide text-neutral-400";
  const previous = previousEntry?.unit_number === unit ? previousEntry : null;

  async function save() {
    setSaving(true);
    setError("");
    setMessage("");
    const response = await fetch("/api/red-oak-drug-box-log", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ unitNumber: unit, logDate: date, boxNumber: box, patientName: patient, csNumber: cs, ioNumber: io, memberId: me, witnessMemberId: witness }),
    });
    const data = await response.json();
    if (!response.ok || !data.ok) {
      setError(data.error || "Unable to save");
      setSaving(false);
      return;
    }
    setBox("");
    setPatient("");
    setCs("");
    setIo("");
    setWitness("");
    setMessage("Entry saved to the permanent department history.");
    await load();
    setSaving(false);
  }

  const name = (id: string) => {
    const person = people.find((item) => item.id === id);
    return person ? person.first_name + " " + person.last_name : "—";
  };

  return (
    <main className={(mode === "mobile" ? "mx-auto max-w-xl" : "mx-auto max-w-7xl") + " space-y-5 text-white"}>
      <header className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#292929] to-[#111] p-5">
        <p className="text-xs font-black uppercase tracking-widest text-red-400">Department EMS Records</p>
        <h1 className="mt-2 text-2xl font-black">Drug Box Inventory Control Log</h1>
        <p className="mt-1 text-sm text-neutral-400">{units.length ? "Units " + units.join(", ") : "No drug boxes configured"} · Running history</p>
      </header>

      {!units.length && !loading ? (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-4 text-sm text-amber-100">
          No drug boxes are configured for this department yet. Add a drug box before recording a control-log entry.
        </section>
      ) : (
        <section className="print:hidden min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#1b1b1b] p-4">
          <h2 className="text-lg font-black">New Log Entry</h2>
          {previous && <p className="my-3 rounded-lg bg-sky-950/30 p-3 text-sm text-sky-100">Most recent Unit {unit} entry: {new Date(previous.created_at).toLocaleString()} · Box # {previous.box_number}. Enter today's number manually.</p>}
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
            <label><span className={label}>Unit</span><select className={input} value={unit} onChange={(event) => setUnit(event.target.value)}>{units.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            <label><span className={label}>Date</span><input className={dateInput} type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
            <label><span className={label}>Drug Box # *</span><input className={input} value={box} onChange={(event) => setBox(event.target.value)} placeholder="Enter every time" /></label>
            <label><span className={label}>Patient Name (optional)</span><input className={input} value={patient} onChange={(event) => setPatient(event.target.value)} /></label>
            <label><span className={label}>CS # (optional)</span><input className={input} value={cs} onChange={(event) => setCs(event.target.value)} /></label>
            <label><span className={label}>IO # (optional)</span><input className={input} value={io} onChange={(event) => setIo(event.target.value)} /></label>
            <label>
              <span className={label}>Member completing log</span>
              <input className={input + " opacity-80"} value={people.find((person) => person.id === me) ? people.find((person) => person.id === me)!.first_name + " " + people.find((person) => person.id === me)!.last_name : "Signed-in member"} readOnly />
              <span className="text-xs text-neutral-500">Initials are generated from your signed-in department personnel record.</span>
            </label>
            <label><span className={label}>Witness</span><select className={input} value={witness} onChange={(event) => setWitness(event.target.value)}><option value="">Select witness</option>{people.filter((person) => person.id !== me).map((person) => <option key={person.id} value={person.id}>{person.first_name} {person.last_name}</option>)}</select></label>
          </div>
          <button disabled={saving || !box.trim() || !me || !witness || !unit} onClick={() => void save()} className="mt-4 min-h-12 w-full rounded-xl bg-red-600 px-5 py-3 font-black disabled:opacity-50">{saving ? "Saving..." : "Save Daily Log Entry"}</button>
          {error && <p role="alert" className="mt-3 rounded bg-red-950 p-3 text-sm text-red-200">{error}</p>}
          {message && <p className="mt-3 rounded bg-emerald-950 p-3 text-sm text-emerald-200">{message}</p>}
        </section>
      )}

      <section className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#1b1b1b] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-lg font-black">History & Hospital Report</h2><p className="text-sm text-neutral-400">Choose a unit and date range, then print or save as PDF.</p></div>
          <button onClick={() => window.print()} className="rounded-lg bg-white px-4 py-2 font-bold text-black print:hidden">Print / Save PDF</button>
        </div>
        <div className="mt-4 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3 print:hidden">
          <label><span className={label}>Unit</span><select className={input} value={filterUnit} onChange={(event) => setFilterUnit(event.target.value)}><option value="all">All Units</option>{units.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
          <label><span className={label}>From</span><input className={dateInput} type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
          <label><span className={label}>Through</span><input className={dateInput} type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left text-sm">
            <thead><tr className="border-b border-white/20 text-xs uppercase text-neutral-400">{["Date / Time", "Unit", "Box #", "Patient", "CS #", "IO #", "Member initials", "Witness initials"].map((value) => <th key={value} className="p-2">{value}</th>)}</tr></thead>
            <tbody>{entries.map((entry) => <tr key={entry.id} className="border-b border-white/10">
              <td className="p-2 whitespace-nowrap">{new Date(entry.log_date + "T12:00:00").toLocaleDateString()}<span className="block text-xs text-neutral-500">{new Date(entry.created_at).toLocaleTimeString()}</span></td>
              <td className="p-2">{entry.unit_number}</td><td className="p-2 font-bold">{entry.box_number}</td><td className="p-2">{entry.patient_name || "—"}</td><td className="p-2">{entry.cs_number || "—"}</td><td className="p-2">{entry.io_number || "—"}</td>
              <td className="p-2 font-bold">{entry.member_initials}<span className="block text-xs font-normal text-neutral-400">{name(entry.member_id)}</span></td>
              <td className="p-2 font-bold">{entry.witness_initials}<span className="block text-xs font-normal text-neutral-400">{name(entry.witness_member_id)}</span></td>
            </tr>)}</tbody>
          </table>
          {loading ? <p className="p-5 text-center text-neutral-400">Loading history…</p> : entries.length === 0 ? <p className="p-5 text-center text-neutral-400">No entries in this date range.</p> : null}
        </div>
      </section>
      <style jsx global>{`@media print {body{background:white!important;color:#111!important}body *{color:#111!important}header,section{background:white!important;border-color:#aaa!important;break-inside:avoid}button{display:none!important}table{min-width:0!important;font-size:8pt}th,td{border:1px solid #999!important;padding:4px!important}}`}</style>
    </main>
  );
}
