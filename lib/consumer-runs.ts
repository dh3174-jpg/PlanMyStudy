import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { Run } from "@/lib/types";
import { WORKSPACE } from "@/lib/workspace";

type Client = Awaited<ReturnType<typeof createClient>>;
// The inner join enforces workspace scope in the same database query as ownership.
const columns = "id,prompt_chain_id,user_id,input_data,output_data,created_at,prompt_chains!inner(workspace)";
export async function recentConsumerRuns(supabase: Client, userId: string): Promise<Run[]> {
  const { data, error } = await supabase.from("prompt_chain_runs").select(columns)
    .eq("user_id", userId).eq("prompt_chains.workspace", WORKSPACE)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(3);
  if (error) throw new Error("Your saved plans could not be loaded. Please try again. If this continues, database access may need configuration.");
  return data ?? [];
}
export async function ownWorkspaceRun(supabase: Client, userId: string, id: number): Promise<Run | null> {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const { data, error } = await supabase.from("prompt_chain_runs").select(columns)
    .eq("id", id).eq("user_id", userId).eq("prompt_chains.workspace", WORKSPACE).maybeSingle();
  if (error) throw new Error("This plan could not be loaded. Please try again or check database access.");
  // Defense in depth, even if database access is broader for a Superadmin.
  return data?.user_id === userId ? data : null;
}
