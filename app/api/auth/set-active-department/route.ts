import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const COOKIE_NAME = "redline_active_department_id";

async function getAuthenticatedMemberships() {
  const authClient = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await authClient.auth.getUser();
  if (authError || !user?.id) {
    return { error: "Not authenticated.", status: 401 as const, memberships: [] as Array<{id:string;name:string}> };
  }

  // Use the service client only on the server to verify the signed-in user's
  // canonical membership links. This is necessary before an active department
  // cookie exists, when tenant RLS correctly refuses to guess a department.
  const admin = createSupabaseAdminClient();
  const { data: links, error: linkError } = await admin
    .from("auth_user_department_memberships")
    .select("department_id, member_id")
    .eq("auth_user_id", user.id);

  if (linkError) {
    return { error: "Unable to verify department memberships.", status: 500 as const, memberships: [] as Array<{id:string;name:string}> };
  }

  const memberIds = Array.from(new Set((links ?? [])
    .map((row) => typeof row.member_id === "string" ? row.member_id : "")
    .filter(Boolean)));
  if (memberIds.length === 0) {
    return { error: "No active department membership was found.", status: 403 as const, memberships: [] as Array<{id:string;name:string}> };
  }

  const { data: members, error: memberError } = await admin
    .from("members")
    .select("id, department_id, role")
    .in("id", memberIds)
    .eq("auth_user_id", user.id)
    .eq("active", true);

  if (memberError) {
    return { error: "Unable to verify department memberships.", status: 500 as const, memberships: [] as Array<{id:string;name:string}> };
  }

  const validMembers = (members ?? []).filter((member) =>
    (links ?? []).some((link) => link.member_id === member.id && link.department_id === member.department_id)
  );
  const departmentIds = Array.from(new Set(validMembers
    .map((member) => typeof member.department_id === "string" ? member.department_id : "")
    .filter(Boolean)));

  if (departmentIds.length === 0) {
    return { error: "No active department membership was found.", status: 403 as const, memberships: [] as Array<{id:string;name:string}> };
  }

  const { data: departments, error: departmentError } = await admin
    .from("departments")
    .select("id, name")
    .in("id", departmentIds)
    .order("name", { ascending: true });

  if (departmentError) {
    return { error: "Unable to load department names.", status: 500 as const, memberships: [] as Array<{id:string;name:string}> };
  }

  return {
    error: null,
    status: 200 as const,
    memberships: (departments ?? [])
      .filter((row) => typeof row.id === "string" && typeof row.name === "string")
      .map((row) => ({ id: row.id as string, name: row.name as string })),
  };
}

export async function GET() {
  const result = await getAuthenticatedMemberships();
  if (result.error) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true, departments: result.memberships });
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json({ ok: false, error: "Invalid request origin." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const departmentId = typeof body?.departmentId === "string" ? body.departmentId : "";
  if (!departmentId) {
    return NextResponse.json({ ok: false, error: "Choose a department." }, { status: 400 });
  }

  const result = await getAuthenticatedMemberships();
  if (result.error) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  const selected = result.memberships.find((department) => department.id === departmentId);
  if (!selected) {
    return NextResponse.json({ ok: false, error: "You do not have access to that department." }, { status: 403 });
  }

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, departmentId, {
    httpOnly: true,
    secure: request.nextUrl.protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  return NextResponse.json({ ok: true, department: selected });
}
