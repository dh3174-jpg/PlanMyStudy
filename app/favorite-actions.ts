"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { ownWorkspaceRun } from "@/lib/consumer-runs";

export async function setPlanFavorite(runId: number, favorite: boolean): Promise<boolean> {
  const { supabase, user } = await requireUser();
  if (typeof favorite !== "boolean") return false;

  try {
    const run = await ownWorkspaceRun(supabase, user.id, runId);
    if (!run) return false;

    const table = supabase.from("study_plan_favorites");
    const { error } = favorite
      ? await table.upsert({ run_id: run.id, user_id: user.id }, { onConflict: "run_id,user_id", ignoreDuplicates: true })
      : await table.delete().eq("run_id", run.id).eq("user_id", user.id);
    if (error) return false;
  } catch {
    return false;
  }

  revalidatePath("/plans");
  revalidatePath("/favorites");
  return true;
}
