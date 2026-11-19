"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { consumerWorkflowId } from "@/lib/consumer-workflows";
import { normalizeConsumerInputs } from "@/lib/consumer-inputs";
import { ownWorkspaceRun } from "@/lib/consumer-runs";
import { runStudyChain } from "@/lib/run-study-chain";

type GenerationState = { error: string | null };

async function generateApprovedRun(session: Awaited<ReturnType<typeof requireUser>>, inputs: unknown) {
  const chainId = await consumerWorkflowId(session.supabase);
  return runStudyChain(session, chainId, inputs, true);
}

function openGeneratedPlan(id: number): never {
  revalidatePath("/home");
  revalidatePath("/plans");
  revalidatePath("/admin");
  redirect(`/plan/${id}`);
}

export async function generateConsumerPlan(_state: GenerationState, form: FormData): Promise<GenerationState> {
  const session = await requireUser();
  let id: number;
  try {
    // Never take a chain ID or an owner ID from form data.
    const inputs = normalizeConsumerInputs(form);
    const run = await generateApprovedRun(session, inputs);
    id = run.id;
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Your study plan could not be generated. Please try again." };
  }
  openGeneratedPlan(id);
}

export async function regenerateConsumerPlan(sourceId: number): Promise<GenerationState> {
  const session = await requireUser();
  let id: number;
  try {
    const source = await ownWorkspaceRun(session.supabase, session.user.id, sourceId);
    if (!source) return { error: "We couldn’t find this study plan in your saved plans." };

    const run = await generateApprovedRun(session, source.input_data);
    id = run.id;
  } catch {
    return { error: "We couldn’t generate another version. Your original plan is still saved. Please try again." };
  }
  openGeneratedPlan(id);
}

export async function generateEditedConsumerPlan(sourceId: number, _state: GenerationState, form: FormData): Promise<GenerationState> {
  const session = await requireUser();
  let id: number;
  try {
    const source = await ownWorkspaceRun(session.supabase, session.user.id, sourceId);
    if (!source) return { error: "We couldn’t find this study plan in your saved plans." };

    const inputs = normalizeConsumerInputs(form);
    const run = await generateApprovedRun(session, inputs);
    id = run.id;
  } catch (error) {
    return { error: error instanceof Error ? error.message : "We couldn’t generate an updated plan. Please try again." };
  }
  openGeneratedPlan(id);
}
