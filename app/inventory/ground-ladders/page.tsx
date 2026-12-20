import GroundLadderWorkspace from "@/components/inventory/GroundLadderWorkspace";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { getCurrentMember } from "@/lib/current-member";
import { loadGroundLadderInventoryData } from "./data";
import { hasDepartmentPermission } from "@/lib/member-permissions";

export const dynamic = "force-dynamic";

export default async function GroundLaddersPage() {
	const supabase = await createSupabaseServerClient();
	const member = await getCurrentMember(supabase);

	if (!member?.departmentId) {
		return (
			
				<div className="mx-auto max-w-3xl rounded-2xl border border-neutral-800 bg-[#2E2E2E] p-8">
					<p className="text-sm font-semibold uppercase tracking-[0.24em] text-red-500">Inventory</p>
					<h1 className="mt-2 text-[2.25rem] font-[700] leading-none tracking-[-0.06em] text-white">Ground Ladders</h1>
					<p className="mt-4 text-neutral-400">You need an active department membership before you can open this inventory workspace.</p>
				</div>
			
		);
	}

	const [data, canManageInventory] = await Promise.all([
		loadGroundLadderInventoryData(supabase, member.departmentId),
		hasDepartmentPermission(supabase, member.departmentId, member.role, "ground_ladder_retire_delete"),
	]);

	return (
		
			<GroundLadderWorkspace
				departmentId={member.departmentId}
				departmentName={member.name ?? null}
				initialRows={data.ladders}
				initialAssignments={data.assignments}
				initialServiceTests={data.serviceTests}
				apparatusOptions={data.apparatusOptions}
				canDeleteLadder={canManageInventory}
			/>
		
	);
}
