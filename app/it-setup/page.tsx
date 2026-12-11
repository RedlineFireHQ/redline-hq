"use client";

import { FormEvent, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function ITSetupPage() {
  const [email, setEmail] = useState("it@redlinefirehq.com");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const normalized = email.trim().toLowerCase();
    if (normalized !== "it@redlinefirehq.com") {
      setError("This setup link is reserved for the Redline HQ IT administrator account.");
      return;
    }
    if (password.length < 12) {
      setError("Use a password with at least 12 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setBusy(true);
    const { data, error: signupError } = await supabase.auth.signUp({
      email: normalized,
      password,
      options: { emailRedirectTo: `${window.location.origin}/login` },
    });
    setBusy(false);

    if (signupError) {
      setError(signupError.message || "Unable to create the IT administrator login.");
      return;
    }
    if (data.session) {
      setMessage("Your IT administrator login is created. You can now sign in.");
    } else {
      setMessage("Check the it@redlinefirehq.com inbox for the confirmation email. Confirm the address, then sign in.");
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#050608] px-5 py-10 text-white">
      <section className="w-full max-w-md rounded-2xl border border-white/10 bg-[#101317] p-7 shadow-2xl">
        <div className="mb-6 flex justify-center">
          <div className="relative h-20 w-56">
            <Image src="/branding/images/redlinesidebarlogo.png" alt="Redline HQ" fill className="object-contain" priority />
          </div>
        </div>
        <h1 className="text-2xl font-semibold">IT Administrator Setup</h1>
        <p className="mt-2 text-sm leading-6 text-zinc-400">Create the separate Redline HQ IT login. This account is not a department roster member.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block text-sm text-zinc-300">IT email
            <input value={email} onChange={e => setEmail(e.target.value)} type="email" required className="mt-2 h-12 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-white" />
          </label>
          <label className="block text-sm text-zinc-300">Password
            <input value={password} onChange={e => setPassword(e.target.value)} type="password" autoComplete="new-password" required minLength={12} className="mt-2 h-12 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-white" />
          </label>
          <label className="block text-sm text-zinc-300">Confirm password
            <input value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} type="password" autoComplete="new-password" required minLength={12} className="mt-2 h-12 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-white" />
          </label>
          {error ? <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p> : null}
          {message ? <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">{message}</p> : null}
          <button disabled={busy} className="h-12 w-full rounded-lg bg-[#ef2b2d] font-semibold disabled:opacity-60">{busy ? "Creating account..." : "Create IT login"}</button>
        </form>
        <p className="mt-5 text-center text-sm text-zinc-400"><Link href="/login" className="underline underline-offset-4 hover:text-white">Return to sign in</Link></p>
      </section>
    </main>
  );
}
