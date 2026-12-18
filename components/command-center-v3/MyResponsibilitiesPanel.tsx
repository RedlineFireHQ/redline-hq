import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { getCurrentMember } from "@/lib/current-member";

type Props = { compact?: boolean };

function formatDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export default async function MyResponsibilitiesPanel({ compact = false }: Props) {
  const db = await createSupabaseServerClient();
  const member = await getCurrentMember(db);
  const todayParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => todayParts.find((item) => item.type === type)?.value ?? "";
  const today = `${part("year")}-${part("month")}-${part("day")}`;

  let groups: Array<{ id: string; title: string; start_date: string; end_date: string }> = [];
  let assetsByGroup = new Map<string, string[]>();
  let coworkersByGroup = new Map<string, string[]>();

  if (member?.departmentId && member.id) {
    const { data: memberships } = await db.from("responsibility_assignment_members")
      .select("group_id").eq("department_id", member.departmentId).eq("member_id", member.id);
    const groupIds = Array.from(new Set((memberships ?? []).map((row) => row.group_id).filter(Boolean)));
    if (groupIds.length) {
      const { data: groupRows } = await db.from("responsibility_assignment_groups")
        .select("id,title,start_date,end_date").eq("department_id", member.departmentId)
        .in("id", groupIds).lte("start_date", today).gte("end_date", today)
        .order("start_date", { ascending: true });
      groups = (groupRows ?? []) as typeof groups;
      const activeIds = groups.map((group) => group.id);
      if (activeIds.length) {
        const [assetResult, memberResult] = await Promise.all([
          db.from("responsibility_assignment_assets").select("group_id,asset_label")
            .eq("department_id", member.departmentId).in("group_id", activeIds),
          db.from("responsibility_assignment_members").select("group_id,member_id")
            .eq("department_id", member.departmentId).in("group_id", activeIds),
        ]);
        const assignedMemberIds = Array.from(new Set((memberResult.data ?? []).map((row) => row.member_id).filter((id) => id !== member.id)));
        const { data: people } = assignedMemberIds.length
          ? await db.from("members").select("id,first_name,last_name").eq("department_id", member.departmentId).in("id", assignedMemberIds)
          : { data: [] as Array<{id:string;first_name:string|null;last_name:string|null}> };
        const nameById = new Map((people ?? []).map((person) => [person.id, [person.first_name, person.last_name].filter(Boolean).join(" ") || "Firefighter"]));
        for (const asset of assetResult.data ?? []) {
          const current = assetsByGroup.get(asset.group_id) ?? [];
          if (asset.asset_label && !current.includes(asset.asset_label)) current.push(asset.asset_label);
          assetsByGroup.set(asset.group_id, current);
        }
        for (const assignment of memberResult.data ?? []) {
          if (assignment.member_id === member.id) continue;
          const current = coworkersByGroup.get(assignment.group_id) ?? [];
          const name = nameById.get(assignment.member_id);
          if (name && !current.includes(name)) current.push(name);
          coworkersByGroup.set(assignment.group_id, current);
        }
      }
    }
  }

  return (
    <section className={compact
      ? "relative rounded-[18px] border border-white/10 bg-[#111111] px-3.5 py-3 shadow-lg"
      : "relative flex h-full min-h-[220px] flex-col overflow-hidden rounded-[22px] border border-white/10 bg-[#101010] shadow-[0_20px_60px_rgba(0,0,0,.45)]"}>
      <div className={compact ? "mb-2 flex items-center justify-between gap-2" : "flex items-center justify-between border-b border-white/10 px-5 py-3"}>
        <h2 className={compact ? "text-[13px] font-semibold uppercase tracking-[.12em] text-white" : "text-[16px] font-semibold uppercase tracking-[.12em] text-white"}>
          My Responsibilities
        </h2>
        <span className="rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-red-300">
          {groups.length} Active
        </span>
      </div>
      <div className={compact ? "space-y-2" : "min-h-0 flex-1 space-y-2 px-5 py-3"}>
        {groups.length === 0 ? (
          <p className="py-2 text-center text-sm text-neutral-400">You have no active assignments at this time.</p>
        ) : groups.map((group) => (
          <div key={group.id} className="rounded-xl border border-white/8 bg-[#0b0b0b] px-3 py-2.5">
            <p className="text-[13px] font-semibold leading-snug text-white">{group.title || "Equipment responsibilities"}</p>
            <p className="mt-1 text-[11px] text-neutral-400">{formatDate(group.start_date)} – {formatDate(group.end_date)}</p>
            <p className="mt-1 text-[12px] leading-snug text-neutral-300">{(assetsByGroup.get(group.id) ?? []).join(", ") || "Equipment details unavailable"}</p>
            <p className="mt-1 text-[11px] text-neutral-400">Also assigned: {(coworkersByGroup.get(group.id) ?? []).join(", ") || "No other firefighters"}</p>
          </div>
        ))}
      </div>
      <Link href="/apparatus/assignments" className={compact
        ? "mt-2 inline-flex items-center text-[11px] font-semibold text-red-300 hover:text-red-200"
        : "mx-5 mb-3 mt-auto inline-flex h-8 items-center justify-center rounded-lg border border-white/10 bg-[#151515] text-[12px] font-semibold text-white hover:border-red-500/40"}>
        View all assignments
      </Link>
    </section>
  );
}
