import Link from "next/link";
import PrintScbaPackFlowTestRecordButton from "@/components/inventory/PrintScbaPackFlowTestRecordButton";
import TestingSessionAttachments from "@/components/inventory/TestingSessionAttachments";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { getCurrentMember } from "@/lib/current-member";

type ScbaPackRow = {
	id: string;
	pack_number: string | null;
	manufacturer: string | null;
	model: string | null;
	serial_number: string | null;
};

type FlowTestRow = {
	id: string;
	test_date: string | null;
	tester: string | null;
	result: string | null;
	notes: string | null;
	created_at: string | null;
	testing_session_id: string | null;
};

interface ScbaPackFlowTestHistoryPageProps {
	searchParams: Promise<{
		packId?: string;
		sessionId?: string;
	}>;
}

function formatDate(value: string | null) {
	if (!value) {
		return "-";
	}

	const parsed = new Date(`${value}T00:00:00`);
	if (Number.isNaN(parsed.getTime())) {
		return value;
	}

	return parsed.toLocaleDateString("en-US", {
		month: "short",
		day: "2-digit",
		year: "numeric",
	});
}

function formatResult(value: string | null) {
	const normalized = (value ?? "").trim().toLowerCase();
	if (normalized === "pass") {
		return "PASS";
	}
	if (normalized === "fail") {
		return "FAIL";
	}
	return value ?? "-";
}

function resultBadgeClasses(value: string | null) {
	const normalized = (value ?? "").trim().toLowerCase();
	if (normalized === "pass") {
		return "border border-green-700/40 bg-green-900/20 text-green-200";
	}
	if (normalized === "fail") {
		return "border border-red-700/40 bg-red-900/20 text-red-200";
	}
	return "border border-white/15 bg-neutral-900 text-neutral-200";
}

export default async function ScbaPackFlowTestHistoryPage({
	searchParams,
}: ScbaPackFlowTestHistoryPageProps) {
	const supabase = await createSupabaseServerClient();
	const currentMember = await getCurrentMember(supabase);
	const departmentId = currentMember?.departmentId ?? null;
	const resolvedSearchParams = await searchParams;
	const packId = typeof resolvedSearchParams.packId === "string" ? resolvedSearchParams.packId.trim() : "";
	const sessionId = typeof resolvedSearchParams.sessionId === "string" ? resolvedSearchParams.sessionId.trim() : "";

	if (sessionId) {
		const { data: session, error: sessionError } = await supabase
			.from("scba_pack_testing_sessions")
			.select("id, test_date, tester, tester_name, company_name, notes, session_notes")
			.eq("department_id", departmentId)
			.eq("id", sessionId)
			.maybeSingle();
		if (sessionError || !session) {
			return <div className="mx-auto max-w-5xl space-y-4"><h1 className="text-3xl font-bold text-white">SCBA Flow Test Session</h1><p className="text-red-300">{sessionError?.message || "Testing session not found."}</p><Link href="/inventory/scba-packs" className="text-blue-300 underline">Back to SCBA Packs</Link></div>;
		}
		const { data: testedRows, error: testedError } = await supabase
			.from("scba_pack_flow_tests")
			.select("id, scba_pack_id, test_date, tester, result, notes")
			.eq("department_id", departmentId)
			.eq("testing_session_id", sessionId)
			.order("created_at", { ascending: true });
		const tests = (testedRows ?? []) as Array<{id:string;scba_pack_id:string;test_date:string|null;tester:string|null;result:string|null;notes:string|null}>;
		const packIds = Array.from(new Set(tests.map((row) => row.scba_pack_id)));
		const { data: testedPacks } = packIds.length ? await supabase.from("scba_packs").select("id, pack_number, manufacturer, model, serial_number").eq("department_id", departmentId).in("id", packIds) : { data: [] as ScbaPackRow[] };
		const packMap = new Map(((testedPacks ?? []) as ScbaPackRow[]).map((row) => [row.id, row]));
		return <div className="mx-auto max-w-6xl space-y-6">
			<div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-red-400">SCBA Packs</p><h1 className="mt-2 text-3xl font-bold text-white">Flow Test Session</h1><p className="mt-2 text-neutral-300">{formatDate(session.test_date)} · {session.tester_name || session.tester || "Tester"}{session.company_name ? " · " + session.company_name : ""}</p>{(session.notes || session.session_notes) ? <p className="mt-2 text-sm text-neutral-400">{session.notes || session.session_notes}</p> : null}</div><Link href="/inventory/scba-packs" className="rounded-lg border border-white/15 bg-neutral-900 px-3 py-2 text-sm text-white">Back to SCBA Packs</Link></div>
			{testedError ? <p className="text-red-300">{testedError.message}</p> : null}
			<section className="rounded-xl border border-neutral-700 bg-[#2E2E2E] p-4"><div className="mb-3 flex flex-wrap gap-4 text-sm"><span className="text-neutral-300">Packs tested: <strong className="text-white">{tests.length}</strong></span><span className="text-green-200">Passed: {tests.filter((row) => (row.result || "").toLowerCase() === "pass").length}</span><span className="text-red-200">Failed: {tests.filter((row) => (row.result || "").toLowerCase() === "fail").length}</span></div><div className="overflow-x-auto"><table className="min-w-full text-left"><thead><tr>{["Pack","Manufacturer / Model","Result","Notes"].map((label)=><th key={label} className="border-b border-white/10 px-3 py-2 text-xs uppercase text-neutral-400">{label}</th>)}</tr></thead><tbody>{tests.map((row)=><tr key={row.id}><td className="border-b border-white/5 px-3 py-3 text-sm font-semibold text-white">{packMap.get(row.scba_pack_id)?.pack_number || row.scba_pack_id}</td><td className="border-b border-white/5 px-3 py-3 text-sm text-neutral-300">{[packMap.get(row.scba_pack_id)?.manufacturer,packMap.get(row.scba_pack_id)?.model,packMap.get(row.scba_pack_id)?.serial_number].filter(Boolean).join(" · ") || "-"}</td><td className="border-b border-white/5 px-3 py-3 text-sm text-neutral-200">{formatResult(row.result)}</td><td className="border-b border-white/5 px-3 py-3 text-sm text-neutral-300">{row.notes || "-"}</td></tr>)}</tbody></table>{tests.length===0 ? <p className="py-6 text-center text-sm text-neutral-400">No pack results were saved in this session.</p> : null}</div></section>
			<TestingSessionAttachments kind="scba-pack-flow" sessionId={sessionId} />
		</div>;
	}

	if (!departmentId) {
		return (
			
				<div className="mx-auto max-w-5xl space-y-6">
					<p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-red-500">SCBA Packs</p>
					<h1 className="mt-2 text-[2.25rem] font-[700] leading-none tracking-[-0.06em] text-white">Flow Test History</h1>
					<p className="text-neutral-400">Unable to determine your department.</p>
				</div>
			
		);
	}

	if (!packId) {
		const { data: sessionRows, error: sessionsError } = await supabase
			.from("scba_pack_testing_sessions")
			.select("id, test_date, tester, tester_name, company_name, notes, session_notes, created_at")
			.eq("department_id", departmentId)
			.order("test_date", { ascending: false })
			.order("created_at", { ascending: false });
		const sessions = sessionRows ?? [];
		const sessionIds = sessions.map((session) => session.id);
		const { data: resultRows } = sessionIds.length
			? await supabase.from("scba_pack_flow_tests")
				.select("testing_session_id, result")
				.eq("department_id", departmentId)
				.in("testing_session_id", sessionIds)
			: { data: [] as Array<{ testing_session_id: string | null; result: string | null }> };
		const counts = new Map<string, { total: number; passed: number; failed: number }>();
		for (const session of sessions) counts.set(session.id, { total: 0, passed: 0, failed: 0 });
		for (const row of resultRows ?? []) {
			if (!row.testing_session_id) continue;
			const count = counts.get(row.testing_session_id);
			if (!count) continue;
			count.total += 1;
			if ((row.result ?? "").toLowerCase() === "pass") count.passed += 1;
			if ((row.result ?? "").toLowerCase() === "fail") count.failed += 1;
		}
		return <div className="mx-auto max-w-6xl space-y-6">
			<div className="flex flex-wrap items-end justify-between gap-3">
				<div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-red-400">SCBA Packs</p><h1 className="mt-2 text-3xl font-bold text-white">Flow Test History</h1><p className="mt-2 text-neutral-300">Saved testing sessions. Open a session to review the tested packs and its supporting documents.</p></div>
				<Link href="/inventory/scba-packs" className="rounded-lg border border-white/15 bg-neutral-900 px-3 py-2 text-sm text-white">Back to SCBA Packs</Link>
			</div>
			{sessionsError ? <p role="alert" className="text-red-300">{sessionsError.message}</p> : null}
			{sessions.length === 0 ? <p className="rounded-xl border border-neutral-700 bg-[#2E2E2E] p-5 text-neutral-400">No flow-testing sessions have been saved yet.</p> : sessions.map((session) => {
				const count = counts.get(session.id) ?? { total: 0, passed: 0, failed: 0 };
				return <section key={session.id} className="space-y-3 rounded-xl border border-neutral-700 bg-[#2E2E2E] p-4">
					<div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-white">{formatDate(session.test_date)} — {session.tester_name || session.tester || "Tester"}{session.company_name ? ", " + session.company_name : ""}</h2><p className="mt-1 text-sm text-neutral-300">{count.total} pack(s) tested · {count.passed} passed · {count.failed} failed</p>{(session.notes || session.session_notes) ? <p className="mt-1 text-sm text-neutral-400">{session.notes || session.session_notes}</p> : null}</div><Link href={`/inventory/scba-packs/flow-test-history?sessionId=${session.id}`} className="rounded-lg border border-white/15 bg-neutral-900 px-3 py-2 text-sm text-white">View Session</Link></div>
				</section>;
			})}
		</div>;
	}

	const { data: packData, error: packError } = await supabase
		.from("scba_packs")
		.select("id, pack_number, manufacturer, model, serial_number")
		.eq("department_id", departmentId)
		.eq("id", packId)
		.maybeSingle();

	if (packError || !packData) {
		return (
			
				<div className="mx-auto max-w-5xl space-y-6">
					<p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-red-500">SCBA Packs</p>
					<h1 className="mt-2 text-[2.25rem] font-[700] leading-none tracking-[-0.06em] text-white">Flow Test History</h1>
					<p className="text-neutral-400">SCBA pack not found.</p>
					<Link
						href="/inventory/scba-packs"
						className="inline-flex rounded-lg border border-white/15 bg-neutral-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-neutral-800"
					>
						Back to SCBA Packs
					</Link>
				</div>
			
		);
	}

	const pack = packData as ScbaPackRow;

	const { data: flowTestRows } = await supabase
		.from("scba_pack_flow_tests")
		.select("id, test_date, tester, result, notes, created_at, testing_session_id")
		.eq("department_id", departmentId)
		.eq("scba_pack_id", packId)
		.order("test_date", { ascending: false })
		.order("created_at", { ascending: false });

	const rows = (flowTestRows ?? []) as FlowTestRow[];
	const sessionIds = Array.from(new Set(rows.map((row) => row.testing_session_id).filter((id): id is string => Boolean(id))));
	const { data: sessionRows } = sessionIds.length ? await supabase
		.from("scba_pack_testing_sessions")
		.select("id, test_date, tester, tester_name, company_name, notes, session_notes")
		.eq("department_id", departmentId)
		.in("id", sessionIds)
		.order("test_date", { ascending: false }) : { data: [] as Array<{id:string}> };
	const sessions = (sessionRows ?? []) as Array<{id:string;test_date:string|null;tester:string|null;tester_name:string|null;company_name:string|null;notes:string|null;session_notes:string|null}>;
	const passCount = rows.filter((row) => (row.result ?? "").trim().toLowerCase() === "pass").length;
	const failCount = rows.filter((row) => (row.result ?? "").trim().toLowerCase() === "fail").length;
	const departmentName = currentMember?.name ?? "Department";

	return (
		
			<div className="mx-auto max-w-6xl space-y-8">
				<div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
					<div>
						<p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-red-500">SCBA Packs</p>
						<h1 className="mt-2 text-[2.25rem] font-[700] leading-none tracking-[-0.06em] text-white">FLOW TEST HISTORY</h1>
						<p className="mt-3 max-w-2xl text-lg text-neutral-400">
							Pack {pack.pack_number ?? pack.id}
							{[pack.manufacturer, pack.model, pack.serial_number].filter(Boolean).length > 0
								? ` • ${[pack.manufacturer, pack.model, pack.serial_number].filter(Boolean).join(" • ")}`
								: ""}
						</p>
					</div>

					<div className="flex flex-wrap gap-2">
						<PrintScbaPackFlowTestRecordButton
							departmentName={departmentName}
							packNumber={pack.pack_number ?? pack.id}
							totalTests={rows.length}
							passCount={passCount}
							failCount={failCount}
							rows={rows.map((row) => ({
								testDate: row.test_date,
								tester: row.tester,
								result: row.result,
								notes: row.notes,
							}))}
						/>
						<Link
							href="/inventory/scba-packs"
							className="inline-flex rounded-lg border border-white/15 bg-neutral-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-neutral-800"
						>
							Back to SCBA Packs
						</Link>
					</div>
				</div>

				<section className="rounded-2xl border border-neutral-800 bg-[#2E2E2E] p-6">
					<div className="overflow-x-auto">
						<table className="min-w-full border-separate border-spacing-0 text-left">
							<thead>
								<tr>
									{["Test Date", "Tester", "Result", "Notes"].map((label) => (
										<th
											key={label}
											scope="col"
											className="border-b border-white/10 px-4 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-neutral-500"
										>
											{label}
										</th>
									))}
								</tr>
							</thead>

							<tbody>
								{rows.length === 0 ? (
									<tr>
										<td colSpan={4} className="border-b border-white/5 px-4 py-8 text-center text-sm text-neutral-400">
											No flow-test history has been recorded for this SCBA pack.
										</td>
									</tr>
								) : (
									rows.map((row) => (
										<tr key={row.id} className="transition hover:bg-white/5">
											<td className="border-b border-white/5 px-4 py-3 text-sm text-white">{formatDate(row.test_date)}</td>
											<td className="border-b border-white/5 px-4 py-3 text-sm text-neutral-200">{row.tester ?? "-"}</td>
											<td className="border-b border-white/5 px-4 py-3 text-sm text-neutral-200">
												<span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${resultBadgeClasses(row.result)}`}>
													{formatResult(row.result)}
												</span>
											</td>
											<td className="border-b border-white/5 px-4 py-3 text-sm text-neutral-200">{row.notes ?? "-"}</td>
										</tr>
									))
								)}
							</tbody>
						</table>
					</div>
				</section>

				{sessions.map((session) => (
					<section key={session.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-700 bg-[#2E2E2E] p-4">
						<div>
							<h2 className="font-bold text-white">{formatDate(session.test_date)} — {session.tester_name || session.tester || "Tester"}{session.company_name ? ", " + session.company_name : ""}</h2>
							{(session.notes || session.session_notes) ? <p className="mt-1 text-sm text-neutral-300">{session.notes || session.session_notes}</p> : null}
						</div>
						<Link href={`/inventory/scba-packs/flow-test-history?sessionId=${session.id}`} className="rounded-lg border border-white/15 bg-neutral-900 px-3 py-2 text-sm text-white">View Session & Documents</Link>
					</section>
				))}}
			</div>
		
	);
}
