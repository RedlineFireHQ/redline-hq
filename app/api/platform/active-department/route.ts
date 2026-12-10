import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== request.nextUrl.origin) {
    return NextResponse.json({ ok: false, error: "Invalid request origin." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const departmentId = typeof body?.departmentId === "string" ? body.departmentId : "";
  if (!departmentId) {
    return NextResponse.json({ ok: false, error: "Choose a department." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user?.id) {
    return NextResponse.json({ ok: false, error: "Not authenticated." }, { status: 401 });
  }

  const { data: isAdmin, error: adminError } = await supabase.rpc("is_platform_admin");
  if (adminError || isAdmin !== true) {
    return NextResponse.json({ ok: false, error: "Redline HQ IT administrator access is required." }, { status: 403 });
  }

  const { data: member, error: memberError } = await supabase
    .from("members")
    .select("id")
    .eq("auth_user_id", user.id)
    .eq("department_id", departmentId)
    .eq("active", true)
    .eq("is_platform_owner", true)
    .maybeSingle();

  if (memberError || !member?.id) {
    return NextResponse.json({ ok: false, error: "The IT administrator department context is not provisioned yet." }, { status: 403 });
  }

  const cookieStore = await cookies();
  cookieStore.set("redline_active_department_id", departmentId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  return NextResponse.json({ ok: true, departmentId });
}
