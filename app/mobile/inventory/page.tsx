import MobileInventory from "@/components/mobile/MobileInventory";
import { getCurrentMember } from "@/lib/current-member";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { loadMobileInventory } from "@/lib/mobile-inventory";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function MobileInventoryPage() {
  const supabase = await createSupabaseServerClient();
  const currentMember = await getCurrentMember(supabase);
  if (!currentMember?.departmentId) return null;

  const { data: department } = await supabase
    .from("departments")
    .select("name")
    .eq("id", currentMember.departmentId)
    .maybeSingle();
  const departmentName =
    typeof department?.name === "string" && department.name.trim()
      ? department.name.trim()
      : "Fire Department";

  try {
    const items = await loadMobileInventory(supabase, currentMember.departmentId);
    return <MobileInventory items={items} initialError={null} departmentName={departmentName} />;
  } catch (error) {
    return (
      <MobileInventory
        items={[]}
        initialError={error instanceof Error ? error.message : "Unable to load inventory."}
        departmentName={departmentName}
      />
    );
  }
}
