import { getCurrentMember } from "@/lib/current-member";
import { canManagePersonnel, hasDepartmentPermission } from "@/lib/member-permissions";
import { runReport } from "@/lib/reports/server-runner";
import type { ReportRunRequest } from "@/lib/reports/types";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { RED_OAK_FIRE_DEPARTMENT_ID } from "@/lib/red-oak-ems-competency";
import { LEWIS_TOWNSHIP_FIRE_DEPARTMENT_ID } from "@/lib/lewis-township";
import { getReportSourceConfig } from "@/lib/reports/registry";

function jsonResponse(payload: unknown, status = 200): Response {
	return new Response(JSON.stringify(payload), {
		status,
		headers: {
			"content-type": "application/json",
		},
	});
}

function asObject(value: unknown) {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null;
}

function toRequestPayload(input: unknown): ReportRunRequest | null {
	const root = asObject(input);
	if (!root) {
		return null;
	}

	const category = typeof root.category === "string" ? root.category : "";
	const searchTerm = typeof root.searchTerm === "string" ? root.searchTerm : "";
	const page = typeof root.page === "number" ? root.page : 1;
	const pageSize = typeof root.pageSize === "number" ? root.pageSize : 50;

	const dateRangeRaw = asObject(root.dateRange);
	const filtersRaw = asObject(root.filters) ?? {};

	if (!category || !dateRangeRaw) {
		return null;
	}

	const preset = typeof dateRangeRaw.preset === "string" ? dateRangeRaw.preset : "custom";
	const from = typeof dateRangeRaw.from === "string" ? dateRangeRaw.from : "";
	const to = typeof dateRangeRaw.to === "string" ? dateRangeRaw.to : "";

	const filters = Object.fromEntries(
		Object.entries(filtersRaw).map(([key, value]) => [key, typeof value === "string" ? value : ""]),
	);

	return {
		category: category as ReportRunRequest["category"],
		searchTerm,
		dateRange: {
			preset: preset as ReportRunRequest["dateRange"]["preset"],
			from,
			to,
		},
		filters,
		page,
		pageSize,
	};
}

export async function POST(request: Request) {
	try {
		const supabase = await createSupabaseServerClient();
		const currentMember = await getCurrentMember(supabase);

		if (!currentMember?.departmentId) {
			return jsonResponse(
				{ ok: false, errorCode: "UNAUTHORIZED", error: "You must be signed in to run reports." },
				401,
			);
		}

		const payload = toRequestPayload(await request.json().catch(() => null));
		if (!payload) {
			return jsonResponse(
				{ ok: false, errorCode: "INVALID_INPUT", error: "Invalid report request payload." },
				400,
			);
		}

		if (payload.category === "ltfr-leave-tracker") {
			if (currentMember.departmentId !== LEWIS_TOWNSHIP_FIRE_DEPARTMENT_ID) {
				return jsonResponse({ ok: false, errorCode: "FORBIDDEN", error: "This report is available only to Lewis Township Fire and Rescue." }, 403);
			}
			const canViewLeave = await canManagePersonnel(supabase, currentMember.departmentId, currentMember.role);
			if (!canViewLeave) return jsonResponse({ ok: false, errorCode: "FORBIDDEN", error: "You do not have permission to view leave records." }, 403);
			const memberId = payload.filters.member_id && payload.filters.member_id !== "all" ? payload.filters.member_id : null;
			let query = supabase.from("ltfr_leave_records").select("id,member_id,leave_type,reason_notes,start_date,anticipated_return_date,actual_return_date,status,members(first_name,last_name)").eq("department_id", currentMember.departmentId);
			if (memberId) query = query.eq("member_id", memberId);
			if (payload.dateRange.from) query = query.gte("start_date", payload.dateRange.from);
			if (payload.dateRange.to) query = query.lte("start_date", payload.dateRange.to);
			const { data, error } = await query.order("start_date", { ascending: false }).order("created_at", { ascending: false });
			if (error) return jsonResponse({ ok: false, errorCode: "QUERY_ERROR", error: "Unable to load the LTFR leave report." }, 500);
			const rows = (data ?? []).map((row: any) => {
				const member = Array.isArray(row.members) ? row.members[0] : row.members;
				const end = row.actual_return_date || new Date().toISOString().slice(0, 10);
				const days = Math.max(0, Math.floor((new Date(end + "T00:00:00Z").getTime() - new Date(row.start_date + "T00:00:00Z").getTime()) / 86400000));
				return { member_name: [member?.first_name, member?.last_name].filter(Boolean).join(" ") || "Unknown Member", leave_type: row.leave_type || "", reason_notes: row.reason_notes || "", start_date: row.start_date, anticipated_return_date: row.anticipated_return_date, actual_return_date: row.actual_return_date, status: row.status || "", days_out: days };
			});
			const department = await supabase.from("departments").select("name").eq("id", currentMember.departmentId).maybeSingle();
			const source = getReportSourceConfig("ltfr-leave-tracker");
			return jsonResponse({ ok: true, comingSoon: false, source: { key: "ltfr-leave-tracker", name: "LTFR Leave Tracker", description: "Lewis Township Fire and Rescue leave records." }, departmentName: department.data?.name ?? "Lewis Township Fire and Rescue", generatedAt: new Date().toISOString(), period: { from: payload.dateRange.from, to: payload.dateRange.to, label: [payload.dateRange.from, payload.dateRange.to].filter(Boolean).join(" – ") || "All Dates", basisLabel: "Leave Start Date" }, filtersApplied: memberId ? [{ label: "Member", value: memberId }] : [], columns: source?.columns ?? [], rows, totalRows: rows.length, page: 1, pageSize: rows.length });
		}

		const hasReportsAccess = await hasDepartmentPermission(supabase, currentMember.departmentId, currentMember.role, "reports_management");
		if (!hasReportsAccess) return jsonResponse({ ok: false, errorCode: "FORBIDDEN", error: "You do not have permission to run reports." }, 403);

		if (payload.category === "physicals") {
			const hasPersonnelAccess = await canManagePersonnel(
				supabase,
				currentMember.departmentId,
				currentMember.role,
			);
			if (!hasPersonnelAccess) {
				return jsonResponse(
					{ ok: false, errorCode: "FORBIDDEN", error: "You do not have permission to view physical records." },
					403,
				);
			}
		}

		if (payload.category === "red-oak-ems-competency" && currentMember.departmentId !== RED_OAK_FIRE_DEPARTMENT_ID) {
			return jsonResponse(
				{ ok: false, errorCode: "FORBIDDEN", error: "This report is available only to Red Oak Fire Department." },
				403,
			);
		}

		const { data: departmentData } = await supabase
			.from("departments")
			.select("name")
			.eq("id", currentMember.departmentId)
			.maybeSingle();

		const result = await runReport(payload, {
			supabase,
			departmentId: currentMember.departmentId,
			departmentName: typeof departmentData?.name === "string" ? departmentData.name : null,
			memberRole: currentMember.role,
		});

		if (!result.ok) {
			const status =
				result.errorCode === "UNAUTHORIZED"
					? 401
					: result.errorCode === "FORBIDDEN"
						? 403
						: result.errorCode === "INVALID_INPUT" || result.errorCode === "INVALID_DATE_RANGE"
							? 400
							: result.errorCode === "SOURCE_NOT_FOUND"
								? 404
								: 500;

			return jsonResponse(result, status);
		}

		return jsonResponse(result, 200);
	} catch (error) {
		const message = error instanceof Error ? error.message : "Unable to run report.";
		return jsonResponse({ ok: false, errorCode: "UNKNOWN_ERROR", error: message }, 500);
	}
}
