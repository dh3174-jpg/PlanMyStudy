"use server";

import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/lib/auth";
import { runStudyChain } from "@/lib/run-study-chain";
import type { Run } from "@/lib/types";

export async function runChain(chainId: number, rawInputs: unknown): Promise<{ run?: Run; error?: string }> {
  const session = await requireSuperadmin();
  try {
    const run = await runStudyChain(session, chainId, rawInputs);
    revalidatePath("/admin");
    return { run };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The chain could not be completed. Please try again." };
  }
}
