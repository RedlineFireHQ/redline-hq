import { NextResponse } from "next/server";
import { getCurrentMember } from "@/lib/current-member";
import { canManagePersonnel } from "@/lib/member-permissions";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { LEWIS_TOWNSHIP_FIRE_DEPARTMENT_ID } from "@/lib/lewis-township";
function json(payload: unknown, status = 200) { return NextResponse.json(payload, { status }); }
async function authorize() {
  const supabase = await createSupabaseServerClient();
  const member = await getCurrentMember(supabase);
  if (!member?.departmentId) return { error: json({ error: "Sign in required." }, 401) } as const;
  if (member.departmentId !== LEWIS_TOWNSHIP_FIRE_DEPARTMENT_ID) return { error: json({ error: "Lewis Township only." }, 403) } as const;
  if (!await canManagePersonnel(supabase, member.departmentId, member.role)) return { error: json({ error: "Personnel management access required." }, 403) } as const;
  return { supabase, member } as const;
}
export async function GET() {
  const c = await authorize(); if ("error" in c) return c.error;
  const { data, error } = await c.supabase.from("ltfr_leave_records").select("id,member_id,leave_type,reason_notes,start_date,anticipated_return_date,actual_return_date,status,members(first_name,last_name)").eq("department_id", c.member.departmentId).order("start_date", { ascending: false });
  if (error) return json({ error: "Unable to load leave records." }, 500);
  return json({ records: data ?? [] });
}
export async function POST(request: Request) {
  return save(request, false);
}
export async function PATCH(request: Request) {
  return save(request, true);
}
async function save(request: Request, update: boolean) {
  const c = await authorize(); if ("error" in c) return c.error;
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object" || typeof b.member_id !== "string" || typeof b.start_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.start_date)) return json({ error: "Select a member and start date." }, 400);
  const { data: member } = await c.supabase.from("members").select("id").eq("id", b.member_id).eq("department_id", c.member.departmentId).maybeSingle();
  if (!member) return json({ error: "Selected member is not part of Lewis Township." }, 400);
  const values = { member_id: b.member_id, leave_type: typeof b.leave_type === "string" ? b.leave_type.trim().slice(0,120) : "", reason_notes: typeof b.reason_notes === "string" ? b.reason_notes.trim().slice(0,4000) : "", start_date: b.start_date, anticipated_return_date: typeof b.anticipated_return_date === "string" && b.anticipated_return_date ? b.anticipated_return_date : null, actual_return_date: typeof b.actual_return_date === "string" && b.actual_return_date ? b.actual_return_date : null, status: typeof b.status === "string" ? b.status.trim().slice(0,120) : "", updated_at: new Date().toISOString() };
  const result = update && typeof b.id === "string"
    ? await c.supabase.from("ltfr_leave_records").update(values).eq("id", b.id).eq("department_id", c.member.departmentId)
    : await c.supabase.from("ltfr_leave_records").insert({ ...values, department_id: c.member.departmentId, created_by: c.member.id });
  if (result.error) return json({ error: "Unable to save. Verify the return dates are not before the start date." }, 400);
  return json({ ok: true });
}