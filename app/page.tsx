import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser, userLandingPath } from "@/lib/auth";

export const instant = false;
export default async function EntryPage() {
  await connection();
  const { supabase, user } = await requireUser();
  redirect(await userLandingPath(supabase, user.id));
}
