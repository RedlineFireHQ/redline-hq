import { createSupabaseServerClient } from "@/lib/supabase-server";
import { cookies } from "next/headers";

type CurrentMemberRole = "firefighter" | "officer" | "administrator";

export type CurrentMember = {
  id: string;
  departmentId: string | null;
  name: string;
  role: CurrentMemberRole;
};

type MemberRow = Record<string, unknown>;

export function selectCurrentMemberRow(
  rows: MemberRow[],
  activeDepartmentId: string,
): MemberRow | null {
  if (activeDepartmentId) {
    const selected = rows.find((row) =>
      typeof row.department_id === "string" && row.department_id === activeDepartmentId
    );
    if (selected) return selected;
  }
  return rows.length === 1 ? rows[0] : null;
}

function normalizeRole(value: unknown): CurrentMemberRole {
  if (typeof value !== "string") return "firefighter";
  const normalized = value.trim().toLowerCase();
  if (normalized === "administrator") return "administrator";
  if (normalized === "officer") return "officer";
  return "firefighter";
}

export async function getCurrentMember(
  existingClient?: Awaited<ReturnType<typeof createSupabaseServerClient>>
): Promise<CurrentMember | null> {
  const supabase = existingClient ?? (await createSupabaseServerClient());
  const cookieStore = await cookies();
  const activeDepartmentId = cookieStore.get("redline_active_department_id")?.value ?? "";

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  const authUserId = typeof user?.id === "string" ? user.id : "";
  const email = user?.email?.trim() ?? "";
  if (authError || !authUserId) return null;

  // Resolve only departments explicitly linked to this authenticated user.
  const { data: links, error: linkError } = await supabase
    .from("auth_user_department_memberships")
    .select("member_id, department_id")
    .eq("auth_user_id", authUserId);

  if (linkError || !links?.length) return null;

  const membershipLinks = links.filter((link) =>
    typeof link.member_id === "string" && typeof link.department_id === "string"
  );
  const selectedLinks = activeDepartmentId
    ? membershipLinks.filter((link) => link.department_id === activeDepartmentId)
    : [];
  // A stale/missing cookie may fall back only when there is exactly one
  // authorized membership. Multi-department accounts must select explicitly.
  const validLinks = selectedLinks.length > 0
    ? selectedLinks
    : membershipLinks.length === 1 ? membershipLinks : [];
  if (validLinks.length === 0) return null;

  const memberIds = validLinks.map((link) => link.member_id);
  const { data, error } = await supabase
    .from("members")
    .select("id, department_id, first_name, last_name, role")
    .in("id", memberIds)
    .eq("auth_user_id", authUserId)
    .eq("active", true);

  if (error) return null;

  const rows = ((data as MemberRow[] | null) ?? []).filter((row) =>
    validLinks.some((link) => link.member_id === row.id && link.department_id === row.department_id)
  );
  const row = selectCurrentMemberRow(rows, activeDepartmentId);
  if (!row) return null;

  const firstName = typeof row.first_name === "string" ? row.first_name.trim() : "";
  const lastName = typeof row.last_name === "string" ? row.last_name.trim() : "";
  const fullName = `${firstName} ${lastName}`.trim();

  return {
    id: typeof row.id === "string" ? row.id : String(row.id ?? ""),
    departmentId: typeof row.department_id === "string" ? row.department_id : null,
    name: fullName || email,
    role: normalizeRole(row.role),
  };
}
