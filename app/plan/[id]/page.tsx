import ConsumerBackHome from "@/components/consumer-back-home";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { ownWorkspaceRun } from "@/lib/consumer-runs";
import { readPlanFavorite } from "@/lib/plan-favorites";
import PlanFavorite from "@/components/plan-favorite";
import { readPlanRating } from "@/lib/plan-feedback";
import ConsumerShell from "@/components/consumer-shell";
import RunViewer from "@/components/run-viewer";
import PlanFeedback from "@/components/plan-feedback";
import PlanNextActions from "@/components/plan-next-actions";

export const instant = false;
export const maxDuration = 300;
export const metadata = { title: "Your study plan | PlanMyStudy" };
export default async function SavedPlan({ params }: PageProps<"/plan/[id]">) {
  await connection();
  const { supabase, user } = await requireUser();
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id)) notFound();
  let run;
  try { run = await ownWorkspaceRun(supabase, user.id, Number(id)); }
  catch { return <ConsumerShell><ConsumerBackHome /><p role="alert" className="alert">Your plan could not be loaded. Please try again. Database access may need configuration if this continues.</p></ConsumerShell>; }
  if (!run) notFound();
  const [feedback, favorite] = await Promise.all([
    readPlanRating(supabase, run.id, user.id)
      .then(rating => ({ rating, loadFailed: false }))
      .catch(() => ({ rating: null, loadFailed: true })),
    readPlanFavorite(supabase, run.id, user.id).catch(() => null),
  ]);
  const input = run.input_data as Record<string, unknown> | null;
  return <ConsumerShell><div className="consumer-results"><ConsumerBackHome />
    <section className="consumer-page-heading"><h1>Your study plan is ready</h1><p>{typeof input?.courses === "string" ? input.courses : "Study plan"}</p></section>
    <PlanFavorite key={`favorite-${run.id}`} runId={run.id} initialFavorite={favorite} />
    <RunViewer run={run} chainName={typeof input?.chainName === "string" ? input.chainName : "Study workflow"} consumer />
    <PlanFeedback key={`feedback-${run.id}`} runId={run.id} initialRating={feedback.rating} loadFailed={feedback.loadFailed} />
    <PlanNextActions key={`actions-${run.id}`} runId={run.id} />
  </div></ConsumerShell>;
}
