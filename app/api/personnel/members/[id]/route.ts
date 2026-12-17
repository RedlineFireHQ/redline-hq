import { getCurrentMember } from "@/lib/current-member";
import { canManagePersonnel } from "@/lib/member-permissions";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { isValidMemberRank, normalizePermissionKeys } from "@/lib/app-permissions";

type UpdateMemberPayload = {
  firstName?: unknown;
  lastName?: unknown;
  email?: unknown;
  phone?: unknown;
  rank?: unknown;
  active?: unknown;
  hireStartDate?: unknown;
  inactiveDate?: unknown;
  specialPermissionsEnabled?: unknown;
  permissionKeys?: unknown;
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json",
    },
  });
}

function normalizeOptionalString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeOptionalDate(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const candidate = value.trim();
  if (!candidate) {
    return null;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(candidate)) {
    return null;
  }

  const parsed = new Date(`${candidate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return candidate;
}

interface RouteContext {
  params: Promise<{
    id: string;
  }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const payload = (await request.json()) as UpdateMemberPayload;

    if (!id) {
      return jsonResponse({ ok: false, error: "Member id is required." }, 400);
    }

    const supabase = await createSupabaseServerClient();
    const currentMember = await getCurrentMember(supabase);

    if (!currentMember?.departmentId) {
      return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
    }

    const hasAccess = await canManagePersonnel(
      supabase,
      currentMember.departmentId,
      currentMember.role,
    );

    if (!hasAccess) {
      return jsonResponse({ ok: false, error: "Forbidden" }, 403);
    }

    const firstName = normalizeOptionalString(payload.firstName);
    const lastName = normalizeOptionalString(payload.lastName);
    const email = normalizeOptionalString(payload.email);
    const phone = normalizeOptionalString(payload.phone);
    const rank = normalizeOptionalString(payload.rank);
    const active = payload.active === false ? false : true;

    // If a date was not included in the request, preserve the stored value.
    // This is essential for edits that only change permissions or contact data.
    const { data: existingMember, error: existingMemberError } = await supabase
      .from("members")
      .select("hire_start_date, inactive_date")
      .eq("id", id)
      .eq("department_id", currentMember.departmentId)
      .maybeSingle();

    if (existingMemberError || !existingMember) {
      return jsonResponse({ ok: false, error: existingMemberError?.message || "Member not found in this department." }, 404);
    }

    const hireStartDate = Object.prototype.hasOwnProperty.call(payload, "hireStartDate")
      ? normalizeOptionalDate(payload.hireStartDate)
      : existingMember.hire_start_date;
    const inactiveDate = Object.prototype.hasOwnProperty.call(payload, "inactiveDate")
      ? normalizeOptionalDate(payload.inactiveDate)
      : existingMember.inactive_date;
    const specialPermissionsEnabled = payload.specialPermissionsEnabled === true;
    const permissionKeys = normalizePermissionKeys(payload.permissionKeys);

    if (!firstName || !lastName) {
      return jsonResponse({ ok: false, error: "First name and last name are required." }, 400);
    }

    if (!isValidMemberRank(rank)) {
      return jsonResponse({ ok: false, error: "Invalid rank." }, 400);
    }

    if (
      typeof payload.hireStartDate === "string" &&
      payload.hireStartDate.trim().length > 0 &&
      !hireStartDate
    ) {
      return jsonResponse({ ok: false, error: "Hire / Start Date must be a valid date." }, 400);
    }

    if (
      typeof payload.inactiveDate === "string" &&
      payload.inactiveDate.trim().length > 0 &&
      !inactiveDate
    ) {
      return jsonResponse({ ok: false, error: "Exit / Inactive Date must be a valid date." }, 400);
    }

    if (active && inactiveDate) {
      return jsonResponse({ ok: false, error: "Exit / Inactive Date must be blank for active members." }, 400);
    }

    if (!active && !inactiveDate) {
      return jsonResponse({ ok: false, error: "Inactive members require an Exit / Inactive Date." }, 400);
    }

    if (hireStartDate && inactiveDate && inactiveDate < hireStartDate) {
      return jsonResponse({ ok: false, error: "Exit / Inactive Date cannot be before Hire / Start Date." }, 400);
    }

    const { data, error } = await supabase.rpc("update_department_member", {
      p_member_id: id,
      p_first_name: firstName,
      p_last_name: lastName,
      p_email: email || null,
      p_phone: phone || null,
      p_rank: rank,
      p_active: active,
      p_special_permissions_enabled: specialPermissionsEnabled,
      p_permission_keys: permissionKeys,
      p_hire_start_date: hireStartDate,
      p_inactive_date: inactiveDate,
      p_department_id: currentMember.departmentId,
    });

    if (error) {
      const message = error.message || "Unable to update member.";
      const lowered = message.toLowerCase();
      const status = lowered.startsWith("forbidden") ? 403 : 400;
      return jsonResponse({ ok: false, error: message }, status);
    }

    return jsonResponse({ ok: true, memberId: String(data) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to update member.";
    return jsonResponse({ ok: false, error: message }, 400);
  }
}
