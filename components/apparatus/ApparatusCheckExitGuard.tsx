"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function ApparatusCheckExitGuard({ sessionId }: { sessionId: string | null }) {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!sessionId) return;
    const isCheckPath = (path: string) =>
      /^\/apparatus\/[^/]+\/daily-check(?:\/checklist)?\/?$/.test(path);
    if (!isCheckPath(pathname)) return;

    let leaving = false;
    const handleClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin !== window.location.origin || isCheckPath(destination.pathname)) return;
      event.preventDefault();
      event.stopPropagation();
      if (leaving) return;
      leaving = true;
      void (async () => {
        const { error: clearError } = await supabase
          .from("apparatus_inspection_checklist_progress")
          .delete()
          .eq("session_id", sessionId);
        if (clearError) {
          leaving = false;
          window.alert("The unfinished apparatus check could not be cleared. Please try leaving again.");
          return;
        }
        const { error: abandonError } = await supabase
          .from("apparatus_check_sessions")
          .update({ state: "abandoned", abandoned_at: new Date().toISOString() })
          .eq("id", sessionId)
          .eq("state", "in_progress")
          .is("completed_at", null);
        if (abandonError) {
          leaving = false;
          window.alert("The unfinished apparatus check could not be closed. Please try again.");
          return;
        }
        router.push(destination.pathname + destination.search + destination.hash);
      })();
    };

    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [pathname, router, sessionId]);

  return null;
}
