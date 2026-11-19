import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function requireSuperadmin() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");
  const { data: profile, error } = await supabase.from("profiles")
    .select("is_superadmin").eq("id", user.id).single();
  if (error || profile?.is_superadmin !== true) redirect("/login?error=unauthorized");
  return { supabase, user };
}

// Consumer access requires a valid session, independently of profile/role setup.
export async function requireUser() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");
  return { supabase, user };
}

export async function userLandingPath(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data, error } = await supabase.from("profiles").select("is_superadmin").eq("id", userId).single();
  return !error && data?.is_superadmin === true ? "/admin" : "/home";
}
