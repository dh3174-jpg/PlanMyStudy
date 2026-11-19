import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { WORKSPACE } from "@/lib/workspace";

export async function consumerWorkflowId(supabase: Awaited<ReturnType<typeof createClient>>): Promise<number> {
  let query = supabase.from("prompt_chains").select("id")
    .eq("workspace", WORKSPACE).eq("name", "Midterm Study Plan");
  const configuredId = process.env.PLANMYSTUDY_CONSUMER_CHAIN_ID;
  if (configuredId) {
    const id = Number(configuredId);
    if (!/^[1-9]\d*$/.test(configuredId) || !Number.isSafeInteger(id)) {
      throw new Error("PLANMYSTUDY_CONSUMER_CHAIN_ID must be a valid Midterm Study Plan chain ID.");
    }
    query = query.eq("id", id);
  }
  const { data, error } = await query.limit(2);
  if (error) {
    console.error("PlanMyStudy consumer chain lookup failed", { code: error.code });
    if (error.code === "42501") {
      throw new Error("Database permissions prevented access to the Midterm Study Plan workflow.");
    }
    throw new Error("The Midterm Study Plan workflow could not be loaded. Try again or contact support.");
  }
  if (!data?.length) {
    console.warn("PlanMyStudy consumer chain lookup returned no visible matches", { pinned: Boolean(configuredId) });
    throw new Error("No approved Midterm Study Plan workflow is visible to this account. Check the configured workflow and student read access.");
  }
  if (data.length > 1) {
    throw new Error("More than one Midterm Study Plan workflow is visible. Set PLANMYSTUDY_CONSUMER_CHAIN_ID to the approved chain ID.");
  }
  return data[0].id;
}
