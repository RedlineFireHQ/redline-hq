import { getCurrentMember } from "@/lib/current-member";
import { hasDepartmentPermission } from "@/lib/member-permissions";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { createSupabaseServerClient } from "@/lib/supabase-server";

type MaintenancePayload = {
  apparatus_id: string;
  deficiency_id: string | null;
  maintenance_type: string;
  completed_by: string | null;
  external_provider_name: string | null;
  service_date: string;
  description: string;
  parts_used: string | null;
  labor_hours: number | null;
  mileage: number | null;
  engine_hours: number | null;
  cost: number | null;
  notes: string | null;
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
}

function sanitizeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9.-]/g, "_");
}

export async function POST(request: Request) {
  const uploadedPaths: string[] = [];
  let recordId: string | null = null;

  try {
    const formData = await request.formData();
    const payloadValue = formData.get("payload");
    const payload = JSON.parse(String(payloadValue ?? "{}")) as MaintenancePayload;
    const photoFiles = formData.getAll("photos").filter((value): value is File => value instanceof File && value.size > 0);
    const attachmentFiles = formData.getAll("attachments").filter((value): value is File => value instanceof File && value.size > 0);

    const supabase = await createSupabaseServerClient();
    const currentMember = await getCurrentMember(supabase);
    if (!currentMember?.departmentId) {
      return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
    }

    const { data: activeMember } = await supabase
      .from("members")
      .select("id")
      .eq("id", currentMember.id)
      .eq("department_id", currentMember.departmentId)
      .eq("active", true)
      .maybeSingle();
    if (!activeMember) return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
    const canManageMaintenance = await hasDepartmentPermission(supabase, currentMember.departmentId, currentMember.role, "maintenance_management");

    // Exactly one performer type per record: a department member OR an
    // external provider (outside person/business), never both.
    const externalProviderName =
      typeof payload.external_provider_name === "string" ? payload.external_provider_name.trim().slice(0, 200) : "";
    payload.external_provider_name = externalProviderName || null;

    if (payload.external_provider_name && payload.completed_by) {
      return jsonResponse({ ok: false, error: "Choose either a department member or an external provider, not both." }, 400);
    }

    if (payload.external_provider_name) {
      // Any department member may record work performed by an outside
      // provider. This grants no ability to attribute work to another member.
      payload.completed_by = null;
    } else if (!canManageMaintenance) {
      payload.completed_by = currentMember.id;
    }

    const { data: apparatus } = await supabase
      .from("apparatus")
      .select("id, name, radio_number, job_number")
      .eq("id", payload.apparatus_id)
      .eq("department_id", currentMember.departmentId)
      .maybeSingle();
    if (!apparatus) return jsonResponse({ ok: false, error: "Apparatus is invalid for this department." }, 400);

    // Resolve an optional linked deficiency by UUID or department-scoped number.
    // An entered value matching the selected apparatus name/radio/job number is
    // treated as an apparatus reference, not a deficiency link. A missing
    // deficiency match must never block saving the maintenance record.
    if (payload.deficiency_id) {
      const enteredReference = payload.deficiency_id.trim();
      // Members sometimes enter the apparatus/unit number in this optional
      // field. If it matches the selected apparatus identifier, it is not a
      // deficiency link; ignore it and continue saving the maintenance record.
      const enteredNormalized = enteredReference.toLocaleLowerCase();
      const apparatusReferences = [apparatus.name, apparatus.radio_number, apparatus.job_number]
        .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
        .map((value) => value.trim().toLocaleLowerCase());
      if (apparatusReferences.includes(enteredNormalized)) {
        payload.deficiency_id = null;
      } else {
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      let deficiency: { id: string } | null = null;

      if (uuidPattern.test(enteredReference)) {
        const { data } = await supabase
          .from("deficiencies")
          .select("id")
          .eq("id", enteredReference)
          .eq("department_id", currentMember.departmentId)
          .maybeSingle();
        deficiency = data;
      } else {
        const { data } = await supabase
          .from("deficiencies")
          .select("id")
          .eq("deficiency_number", enteredReference)
          .eq("department_id", currentMember.departmentId)
          .maybeSingle();
        deficiency = data;
      }

      if (deficiency) {
        payload.deficiency_id = deficiency.id;
      } else if (uuidPattern.test(enteredReference)) {
        // A UUID is an explicit record reference, not free-form apparatus text.
        // Never silently discard an invalid or cross-department record link.
        return jsonResponse({ ok: false, error: "Deficiency is invalid for this department." }, 400);
      } else {
        // Non-UUID values may be apparatus/unit references entered in this
        // optional field. Preserve the maintenance save, but do not link them.
        payload.deficiency_id = null;
        const referenceNote = `Unlinked deficiency reference entered: ${enteredReference} (no matching deficiency record found in this department).`;
        payload.notes = payload.notes ? `${payload.notes.trim()}\\n\\n${referenceNote}` : referenceNote;
      }
      }
    }

    if (payload.completed_by) {
      const { data: completedByMember } = await supabase
        .from("members")
        .select("id")
        .eq("id", payload.completed_by)
        .eq("department_id", currentMember.departmentId)
        .maybeSingle();
      if (!completedByMember) return jsonResponse({ ok: false, error: "Completed-by member is invalid for this department." }, 400);
    }

    const admin = createSupabaseAdminClient();
    recordId = crypto.randomUUID();
    const basePath = `${currentMember.departmentId}/maintenance/${recordId}`;
    const uploadFiles = async (files: File[], folder: "photos" | "attachments") => {
      const paths: string[] = [];
      for (const [index, file] of files.entries()) {
        const path = `${basePath}/${folder}/${Date.now()}-${index}-${sanitizeFileName(file.name || `${folder}-${index + 1}`)}`;
        const { error } = await admin.storage.from("deficiency-photos").upload(path, file, { cacheControl: "3600", upsert: false });
        if (error) throw new Error(error.message || `Unable to upload ${folder}.`);
        paths.push(path);
        uploadedPaths.push(path);
      }
      return paths;
    };

    const { error: insertError } = await admin.from("maintenance_records").insert({
      id: recordId,
      department_id: currentMember.departmentId,
      apparatus_id: payload.apparatus_id,
      deficiency_id: payload.deficiency_id ?? null,
      maintenance_type: payload.maintenance_type,
      completed_by: payload.completed_by ?? null,
      external_provider_name: payload.external_provider_name ?? null,
      service_date: payload.service_date,
      description: payload.description,
      parts_used: payload.parts_used ?? null,
      labor_hours: payload.labor_hours ?? null,
      mileage: payload.mileage ?? null,
      engine_hours: payload.engine_hours ?? null,
      cost: payload.cost ?? null,
      notes: payload.notes ?? null,
      photos: [],
      attachments: [],
    });
    if (insertError) throw new Error(insertError.message || "Unable to create maintenance record.");

    const photos = await uploadFiles(photoFiles, "photos");
    const attachments = await uploadFiles(attachmentFiles, "attachments");
    const { data: record, error: updateError } = await admin
      .from("maintenance_records")
      .update({ photos, attachments })
      .eq("id", recordId)
      .eq("department_id", currentMember.departmentId)
      .select("id, maintenance_number, deficiency_id")
      .single();
    if (updateError || !record) throw new Error(updateError?.message || "Unable to attach maintenance files.");

    if (record.deficiency_id && record.maintenance_number) {
      const { error: historyError } = await admin.from("deficiency_history").insert({
        deficiency_id: record.deficiency_id,
        event_type: "Maintenance",
        event_description: `Linked Maintenance Record created (${record.maintenance_number}).`,
        member_id: payload.completed_by,
      });
      if (historyError) console.error("maintenance history link insert failed", historyError);
    }

    return jsonResponse({ ok: true, record });
  } catch (error) {
    const admin = createSupabaseAdminClient();
    if (recordId) await admin.from("maintenance_records").delete().eq("id", recordId);
    if (uploadedPaths.length > 0) await admin.storage.from("deficiency-photos").remove(uploadedPaths);
    return jsonResponse({ ok: false, error: error instanceof Error ? error.message : "Unable to create maintenance record." }, 400);
  }
}
