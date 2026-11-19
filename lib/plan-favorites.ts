import "server-only";
import type { createClient } from "@/lib/supabase/server";

export async function readPlanFavorite(
  supabase: Awaited<ReturnType<typeof createClient>>,
  runId: number,
  userId: string,
): Promise<boolean> {
  const { data, error } = await supabase.from("study_plan_favorites")
    .select("run_id").eq("run_id", runId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data !== null;
}
