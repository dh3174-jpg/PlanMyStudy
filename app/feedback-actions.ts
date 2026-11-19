"use server";

import { requireUser } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { ownWorkspaceRun } from "@/lib/consumer-runs";
import { isPlanRating } from "@/lib/plan-feedback";

export async function savePlanRating(runId: number, rating: unknown): Promise<"saved" | "updated" | "error"> {
  const { supabase, user } = await requireUser();
  if (!isPlanRating(rating)) return "error";

  try {
    const run = await ownWorkspaceRun(supabase, user.id, runId);
    if (!run) return "error";

    // Let the unique key decide whether this is a new vote, including on concurrent submits.
    const inserted = await supabase.from("study_plan_feedback")
      .upsert({ run_id: run.id, user_id: user.id, rating }, { onConflict: "run_id,user_id", ignoreDuplicates: true })
      .select("rating");
    if (inserted.error) return "error";
    if (inserted.data?.[0]?.rating === rating) return refreshPlanLists("saved");
    if (inserted.data?.length !== 0) return "error";

    const updated = await supabase.from("study_plan_feedback")
      .update({ rating, updated_at: new Date().toISOString() })
      .eq("run_id", run.id).eq("user_id", user.id)
      .select("rating").single();
    return !updated.error && updated.data?.rating === rating ? refreshPlanLists("updated") : "error";
  } catch {
    return "error";
  }
}

function refreshPlanLists(status: "saved" | "updated") {
  revalidatePath("/plans");
  revalidatePath("/favorites");
  return status;
}
