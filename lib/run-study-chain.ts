import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { WORKSPACE } from "@/lib/workspace";
import { validateInputs } from "@/lib/study-plan";
import { executeStudyChain } from "@/lib/gemini";
import type { Run } from "@/lib/types";

// Call only after authorization. Consumer callers resolve the approved ID server-side.
export async function runStudyChain(
  { supabase, user }: { supabase: Awaited<ReturnType<typeof createClient>>; user: { id: string } },
  chainId: number, rawInputs: unknown, consumer = false,
): Promise<Run> {
  if (!Number.isSafeInteger(chainId) || chainId <= 0) throw new Error("Choose a valid prompt chain.");
  const inputs = validateInputs(rawInputs);
  const { data: chain, error: chainError } = await supabase.from("prompt_chains")
    .select("id,name").eq("workspace", WORKSPACE).eq("id", chainId).single();
  if (chainError || !chain) throw new Error("This chain is not available in PlanMyStudy.");
  const { data: steps, error: stepError } = await supabase.from("prompt_chain_steps")
    .select("prompt_text,step_order,id").eq("prompt_chain_id", chain.id).order("step_order").order("id");
  if (stepError) {
    if (consumer) console.error("PlanMyStudy consumer step lookup failed", { code: stepError.code, chainId });
    throw new Error("Could not load the chain steps. No run was started.");
  }
  if (consumer && !steps?.length) {
    throw new Error("No Midterm Study Plan steps are visible to this account. Check that the approved chain has steps and that students can read them.");
  }
  const output = await executeStudyChain(steps ?? [], inputs);
  // Recheck membership after generation: a chain may have been removed while
  // the provider was working. RLS also rechecks authorization on the insert.
  const { data: currentChain, error: currentError } = await supabase.from("prompt_chains")
    .select("id").eq("workspace", WORKSPACE).eq("id", chain.id).single();
  if (currentError || !currentChain) throw new Error("The chain is no longer available. The generated result was not saved.");
  const { data: run, error: saveError } = await supabase.from("prompt_chain_runs").insert({
    prompt_chain_id: chain.id, user_id: user.id,
    input_data: { ...inputs, chainName: chain.name, ...(consumer ? { experience: "consumer" } : {}) }, output_data: output,
  }).select("id,prompt_chain_id,user_id,input_data,output_data,created_at").single();
  if (saveError || !run) {
    if (consumer) console.error("PlanMyStudy consumer run save failed", { code: saveError?.code, chainId });
    throw new Error("Generation completed, but the run could not be saved. Check database access before retrying; retrying will generate again.");
  }
  return run;
}
