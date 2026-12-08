import { getCurrentMember } from "@/lib/current-member";
import { createSupabaseServerClient } from "@/lib/supabase-server";

const initials = (first: string, last: string) =>
  ((first.trim()[0] || "") + (last.trim()[0] || "")).toUpperCase();

async function getContext() {
  const supabase = await createSupabaseServerClient();
  const member = await getCurrentMember(supabase);
  if (!member?.departmentId) {
    return { response: Response.json({ ok: false, error: "Unauthorized" }, { status: 401 }) } as const;
  }
  return { supabase, member, departmentId: member.departmentId } as const;
}

export async function GET(request: Request) {
  const context = await getContext();
  if ("response" in context) return context.response;

  const url = new URL(request.url);
  const requestedUnit = url.searchParams.get("unit") || "all";
  const currentUnit = url.searchParams.get("currentUnit") || "";
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  const [boxes, people] = await Promise.all([
    context.supabase
      .from("drug_boxes")
      .select("squad_number")
      .eq("department_id", context.departmentId)
      .order("squad_number", { ascending: true }),
    context.supabase
      .from("members")
      .select("id,first_name,last_name")
      .eq("department_id", context.departmentId)
      .eq("active", true),
  ]);

  if (boxes.error || people.error) {
    return Response.json(
      { ok: false, error: boxes.error?.message || people.error?.message || "Unable to load department drug boxes." },
      { status: 400 },
    );
  }

  const units = Array.from(new Set((boxes.data || []).map((box) => String(box.squad_number || "").trim()).filter(Boolean)));
  if (requestedUnit !== "all" && !units.includes(requestedUnit)) {
    return Response.json({ ok: false, error: "That drug box is not configured for this department." }, { status: 400 });
  }

  let logsQuery = context.supabase
    .from("drug_box_inventory_control_logs")
    .select("*")
    .eq("department_id", context.departmentId)
    .order("log_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (requestedUnit !== "all") logsQuery = logsQuery.eq("unit_number", requestedUnit);
  if (from) logsQuery = logsQuery.gte("log_date", from);
  if (to) logsQuery = logsQuery.lte("log_date", to);

  const selectedCurrentUnit = units.includes(currentUnit) ? currentUnit : (units[0] || "");
  const previousQuery = selectedCurrentUnit
    ? context.supabase
        .from("drug_box_inventory_control_logs")
        .select("*")
        .eq("department_id", context.departmentId)
        .eq("unit_number", selectedCurrentUnit)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
    : Promise.resolve({ data: null, error: null });

  const [logs, previous] = await Promise.all([logsQuery, previousQuery]);
  if (logs.error || previous.error) {
    return Response.json({ ok: false, error: logs.error?.message || previous.error?.message || "Unable to load log history." }, { status: 400 });
  }

  return Response.json({
    ok: true,
    entries: logs.data || [],
    members: people.data || [],
    units,
    currentMemberId: context.member.id,
    previousEntry: previous.data || null,
  });
}

export async function POST(request: Request) {
  const context = await getContext();
  if ("response" in context) return context.response;

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return Response.json({ ok: false, error: "Invalid request." }, { status: 400 });

  const unit = String(body.unitNumber || "").trim();
  const box = String(body.boxNumber || "").trim();
  const date = String(body.logDate || "");
  const memberId = String(body.memberId || "");
  const witnessId = String(body.witnessMemberId || "");

  if (!unit || !box || !/^\\d{4}-\\d{2}-\\d{2}$/.test(date) || !memberId || memberId !== context.member.id || !witnessId || memberId === witnessId) {
    return Response.json({ ok: false, error: "Enter the date, unit, drug box number, member and a different witness." }, { status: 400 });
  }

  const [boxResult, peopleResult] = await Promise.all([
    context.supabase
      .from("drug_boxes")
      .select("squad_number")
      .eq("department_id", context.departmentId)
      .eq("squad_number", unit)
      .maybeSingle(),
    context.supabase
      .from("members")
      .select("id,first_name,last_name")
      .eq("department_id", context.departmentId)
      .eq("active", true)
      .in("id", [memberId, witnessId]),
  ]);

  if (boxResult.error || !boxResult.data) {
    return Response.json({ ok: false, error: "That drug box is not configured for this department." }, { status: 400 });
  }
  const people = peopleResult.data || [];
  if (peopleResult.error || people.length !== 2) {
    return Response.json({ ok: false, error: "Both people must be active members of this department." }, { status: 400 });
  }

  const member = people.find((person) => person.id === memberId)!;
  const witness = people.find((person) => person.id === witnessId)!;
  const { data, error } = await context.supabase
    .from("drug_box_inventory_control_logs")
    .insert({
      department_id: context.departmentId,
      unit_number: unit,
      log_date: date,
      box_number: box,
      patient_name: String(body.patientName || "").trim() || null,
      cs_number: String(body.csNumber || "").trim() || null,
      io_number: String(body.ioNumber || "").trim() || null,
      member_id: memberId,
      member_initials: initials(member.first_name, member.last_name),
      witness_member_id: witnessId,
      witness_initials: initials(witness.first_name, witness.last_name),
      created_by_member_id: context.member.id,
    })
    .select("*")
    .single();

  if (error || !data) {
    return Response.json({ ok: false, error: error?.message || "Unable to save." }, { status: 400 });
  }
  return Response.json({ ok: true, entry: data });
}
