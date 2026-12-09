"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function DiscardApparatusCheckButton({ sessionId, destination = "/apparatus", compact = false, label = "Discard Unfinished Check" }: { sessionId: string | null; destination?: string; compact?: boolean; label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function discard() {
    if (!window.confirm("Discard this unfinished check? Your checklist marks will be cleared. Completed inspections will not be affected.")) return;
    if (!sessionId) {
      setError("No active check session was found. Refresh before trying again.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: clearError } = await supabase
      .from("apparatus_inspection_checklist_progress")
      .delete()
      .eq("session_id", sessionId);
    if (clearError) {
      setError(clearError.message || "Unable to clear the unfinished checklist marks. Please try again.");
      setBusy(false);
      return;
    }
    const { data: session, error: sessionError } = await supabase
      .from("apparatus_check_sessions")
      .update({ state: "abandoned", abandoned_at: new Date().toISOString() })
      .eq("id", sessionId)
      .eq("state", "in_progress")
      .is("completed_at", null)
      .select("id")
      .maybeSingle();
    if (sessionError || !session?.id) {
      setError(sessionError?.message || "This check is already completed or is no longer active. Its draft marks were cleared.");
      setBusy(false);
      return;
    }
    router.replace(destination);
    router.refresh();
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <button type="button" onClick={() => void discard()} disabled={busy || !sessionId} className={compact ? "min-h-10 rounded-lg border border-red-500/40 px-3 py-2 text-xs font-bold uppercase text-red-200 disabled:opacity-50" : "min-h-11 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm font-bold text-red-100 disabled:opacity-50"}>
        {busy ? "Discarding..." : label}
      </button>
      {error ? <p role="alert" className="text-xs text-red-300">{error}</p> : null}
    </div>
  );
}
