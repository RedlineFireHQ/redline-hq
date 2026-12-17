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

  const { error } = await supabase.rpc("it_open_department", { p_department_id: departmentId });
  if (error) {
    const message = error.message || "";
    const status = message.includes("not authorized") || message.includes("administrator access") ? 403
      : message.includes("not found") ? 404 : 500;
    return NextResponse.json({
      ok: false,
      error: status === 403 ? "Redline HQ IT administrator access is required."
        : status === 404 ? "Department not found."
        : "Unable to open department context.",
    }, { status });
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
