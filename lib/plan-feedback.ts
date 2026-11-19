import "server-only";
import type { createClient } from "@/lib/supabase/server";

export type PlanRating = "helpful" | "needs_improvement";

export function isPlanRating(value: unknown): value is PlanRating {
  return value === "helpful" || value === "needs_improvement";
}

export async function readPlanRating(
  supabase: Awaited<ReturnType<typeof createClient>>,
  runId: number,
  userId: string,
): Promise<PlanRating | null> {
  const { data, error } = await supabase.from("study_plan_feedback")
    .select("rating").eq("run_id", runId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return isPlanRating(data?.rating) ? data.rating : null;
}
