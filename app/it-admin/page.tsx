"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { supabase } from "@/lib/supabase";

type Department = { id: string; name: string; city: string | null; state: string | null };

export default function ITAdminPage() {
  const router = useRouter();
  const { user, session, isLoading, signOut } = useAuth();
  const [allowed, setAllowed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("IA");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [createdCode, setCreatedCode] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    const { data: isAdmin, error: accessError } = await supabase.rpc("is_platform_admin" as never);
    if (accessError || isAdmin !== true) {
      setAllowed(false);
      setChecking(false);
      return;
    }
    setAllowed(true);
    const { data, error: listError } = await supabase.from("departments").select("id,name,city,state").order("name");
    if (listError) setError(listError.message);
    else setDepartments((data ?? []) as Department[]);
    setChecking(false);
  }, [user]);

  useEffect(() => {
    if (!isLoading && !session) {
      router.replace("/login");
      return;
    }
    if (!isLoading && user) {
      const timeoutId = window.setTimeout(() => { void load(); }, 0);
      return () => window.clearTimeout(timeoutId);
    }
  }, [isLoading, session, user, load, router]);

  async function createDepartment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setCreatedCode("");
    const { data, error: createError } = await supabase.rpc("create_platform_department" as never, {
      p_name: name.trim(),
      p_city: city.trim() || null,
      p_state: state.trim() || null,
    } as never);
    setBusy(false);
    if (createError) {
      setError(createError.message || "Unable to create department.");
      return;
    }
    const row = (Array.isArray(data) ? data[0] : null) as { department_id?: string; department_name?: string; registration_code?: string } | null;
    if (!row?.department_id || !row.registration_code) {
      setError("The department was created, but its registration code was not returned. Contact support before retrying.");
      return;
    }
    setCreatedCode(row.registration_code);
    setName("");
    setCity("");
    await load();
  }

  async function openDepartment(departmentId: string) {
    setBusy(true);
    setError("");
    const response = await fetch("/api/platform/active-department", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ departmentId }),
    });
    const result = await response.json().catch(() => null);
    setBusy(false);
    if (!response.ok || !result?.ok) {
      setError(result?.error || "Unable to open department.");
      return;
    }
    router.push("/");
    router.refresh();
  }

  if (isLoading || checking) return <main className="min-h-screen bg-[#07090c] p-8 text-white">Loading IT administration...</main>;
  if (!allowed) return <main className="min-h-screen bg-[#07090c] p-8 text-white"><h1 className="text-2xl font-semibold">Access denied</h1><p className="mt-2 text-zinc-400">This account is not authorized as a Redline HQ IT administrator.</p><Link className="mt-5 inline-block underline" href="/login">Return to sign in</Link></main>;

  return (
    <main className="min-h-screen bg-[#07090c] px-5 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div><p className="text-xs font-semibold uppercase tracking-[.2em] text-[#ef2b2d]">Redline HQ</p><h1 className="mt-2 text-3xl font-semibold">IT Administration</h1><p className="mt-1 text-sm text-zinc-400">{user?.email}</p></div>
          <button onClick={async () => { await signOut(); router.replace("/login"); }} className="rounded-lg border border-white/15 px-4 py-2 text-sm text-zinc-300 hover:bg-white/5">Sign out</button>
        </header>
        <section className="mt-8 grid gap-6 lg:grid-cols-[.9fr_1.1fr]">
          <div className="rounded-2xl border border-white/10 bg-[#11151a] p-6">
            <h2 className="text-xl font-semibold">Create department</h2>
            <p className="mt-2 text-sm leading-6 text-zinc-400">Create a new department without adding yourself to its firefighter roster.</p>
            <form onSubmit={createDepartment} className="mt-5 space-y-4">
              <label className="block text-sm text-zinc-300">Department name<input required maxLength={160} value={name} onChange={e=>setName(e.target.value)} className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-white" /></label>
              <label className="block text-sm text-zinc-300">City<input value={city} onChange={e=>setCity(e.target.value)} className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-white" /></label>
              <label className="block text-sm text-zinc-300">State<input maxLength={2} value={state} onChange={e=>setState(e.target.value.toUpperCase())} className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-white" /></label>
              <button disabled={busy} className="h-11 w-full rounded-lg bg-[#ef2b2d] font-semibold disabled:opacity-50">{busy ? "Working..." : "Create department"}</button>
            </form>
            {createdCode ? <div className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4"><p className="text-sm font-semibold text-emerald-200">Department created. Save this registration code now:</p><p className="mt-2 break-all font-mono text-lg text-white">{createdCode}</p><button onClick={()=>navigator.clipboard.writeText(createdCode)} className="mt-3 rounded-lg border border-white/15 px-3 py-2 text-sm">Copy code</button></div> : null}
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#11151a] p-6">
            <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-semibold">Departments</h2><span className="text-sm text-zinc-500">{departments.length} total</span></div>
            <div className="mt-5 space-y-2">
              {departments.map(dept=><div key={dept.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-4"><div><p className="font-medium">{dept.name}</p><p className="mt-1 text-xs text-zinc-500">{[dept.city,dept.state].filter(Boolean).join(", ") || "Location not set"}</p></div><button disabled={busy} onClick={()=>void openDepartment(dept.id)} className="rounded-lg border border-white/15 px-3 py-2 text-sm hover:border-[#ef2b2d] disabled:opacity-50">Open</button></div>)}
              {departments.length===0 ? <p className="py-8 text-center text-sm text-zinc-500">No departments found.</p> : null}
            </div>
          </div>
        </section>
        {error ? <p role="alert" className="mt-5 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{error}</p> : null}
        <p className="mt-8 text-xs leading-5 text-zinc-500">IT access is limited to the department currently selected.</p>
      </div>
    </main>
  );
}
