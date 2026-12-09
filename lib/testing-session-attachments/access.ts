import { getActiveDepartmentMember } from "@/lib/pump-tests/access";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const attachmentKinds = {
  "scba-pack-flow": { sessionTable: "scba_pack_testing_sessions", attachmentTable: "scba_pack_flow_attachments", bucket: "scba-pack-flow-attachments", permission: "scba_pack_inspection_testing" },
  "fire-hose": { sessionTable: "fire_hose_testing_sessions", attachmentTable: "fire_hose_testing_attachments", bucket: "fire-hose-testing-attachments", permission: "fire_hose_inspection_testing" },
} as const;
export type AttachmentKind = keyof typeof attachmentKinds;
export function isAttachmentKind(value: string): value is AttachmentKind { return value in attachmentKinds; }
export async function testingSessionActor(kind: AttachmentKind, sessionId: string) {
  const supabase = await createSupabaseServerClient();
  const member = await getActiveDepartmentMember(supabase);
  if (!member) return null;
  const config = attachmentKinds[kind];
  const { data: session, error } = await supabase.from(config.sessionTable).select("id").eq("id",sessionId).eq("department_id",member.departmentId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!session) return null;
  const permission = await supabase.rpc("member_has_inventory_permission",{p_department_id:member.departmentId,p_permission_key:config.permission});
  if (permission.error) throw new Error(permission.error.message);
  if (permission.data !== true) return null;
  return { ...member, supabase, admin:createSupabaseAdminClient(), config };
}
export function attachmentJson(body: unknown,status=200) { return Response.json(body,{status,headers:{"cache-control":"no-store"}}); }
