import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { isPlanRating, type PlanRating } from "@/lib/plan-feedback";
import { WORKSPACE } from "@/lib/workspace";

type Client = Awaited<ReturnType<typeof createClient>>;

export type PlanListEntry = {
  id: number;
  created_at: string;
  course: string | null;
  recommended_type: string | null;
  rating: PlanRating | null;
  favorite: boolean | null;
};

export async function listConsumerPlans(supabase: Client, userId: string, favoritesOnly: boolean) {
  const plans: PlanListEntry[] = [];
  const columns = "id,created_at,course:input_data->>courses,recommended_type:output_data->>recommendedPlan,prompt_chains!inner(workspace)";
  const favoritesColumns = `${columns},study_plan_favorites!inner(run_id)` as const;
  const pageSize = 100;
  let metadataUnavailable = false;

  while (true) {
    const offset = plans.length;
    let query = supabase.from("prompt_chain_runs")
      .select(favoritesOnly ? favoritesColumns : columns)
      .eq("user_id", userId).eq("prompt_chains.workspace", WORKSPACE);

    if (favoritesOnly) query = query.eq("study_plan_favorites.user_id", userId);
    const { data, error } = await query.order("created_at", { ascending: false })
      .order("id", { ascending: false }).range(offset, offset + pageSize - 1)
      .overrideTypes<Omit<PlanListEntry, "rating" | "favorite">[], { merge: false }>();
    if (error) throw error;
    if (!data?.length) return { plans, metadataUnavailable };

    const ids = data.map(run => run.id);
    const [feedback, favorites] = await Promise.all([
      supabase.from("study_plan_feedback").select("run_id,rating").eq("user_id", userId).in("run_id", ids),
      favoritesOnly ? null
        : supabase.from("study_plan_favorites").select("run_id").eq("user_id", userId).in("run_id", ids),
    ]);
    metadataUnavailable ||= Boolean(feedback.error || favorites?.error);
    const ratings = new Map(feedback.data?.map(row => [row.run_id, row.rating]));
    const favoriteIds = new Set(favorites?.data?.map(row => row.run_id));

    for (const { id, created_at, course, recommended_type } of data) {
      const rating = ratings.get(id);
      plans.push({
        id, created_at, course, recommended_type,
        rating: isPlanRating(rating) ? rating : null,
        favorite: favoritesOnly ? true : favorites?.error ? null : favoriteIds.has(id),
      });
    }
  }
}
