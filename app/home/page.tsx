import Link from "next/link";
import { connection } from "next/server";
import { requireUser } from "@/lib/auth";
import { recentConsumerRuns } from "@/lib/consumer-runs";
import { readPlanRating } from "@/lib/plan-feedback";
import { isStudyOutput } from "@/lib/study-plan";
import ConsumerShell from "@/components/consumer-shell";
import type { Run } from "@/lib/types";

export const instant = false;
export const metadata = { title: "Home | PlanMyStudy" };
const planLabels = { balanced: "Balanced Plan", intensive: "Intensive Plan", flexible: "Flexible Plan" };
const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" });

export default async function ConsumerHome() {
  await connection();
  const { supabase, user } = await requireUser();
  let runs: Run[] = [];
  let error: string | null = null;
  try { runs = await recentConsumerRuns(supabase, user.id); }
  catch (cause) { error = cause instanceof Error ? cause.message : "Your plans could not be loaded."; }

  const recentPlans = await Promise.all(runs.map(async run => ({
    run,
    rating: await readPlanRating(supabase, run.id, user.id).catch(() => null),
  })));

  return <ConsumerShell>
    <section className="consumer-intro">
      <h1>Turn exam stress into a plan.</h1>
      <p>Tell us what you’re preparing for, what feels difficult, and when you can study. We’ll turn it into a personalized plan.</p>
      <Link className="consumer-primary" href="/create">Create my study plan</Link>
    </section>
    <section className="consumer-recent"><h2>Your plans</h2>
      {error ? <p role="alert" className="alert">{error}</p> : recentPlans.length ? <ul className="consumer-library-list">{recentPlans.map(({ run, rating }) => {
        const input = run.input_data as Record<string, unknown> | null;
        const label = typeof input?.courses === "string" ? input.courses.trim() || "Study plan" : "Study plan";
        const recommendation = isStudyOutput(run.output_data) ? planLabels[run.output_data.recommendedPlan] : null;
        const ratingLabel = rating === "helpful" ? "Helpful" : rating === "needs_improvement" ? "Needs improvement" : null;
        return <li key={run.id}>
          <Link className="consumer-library-card consumer-recent-card" href={`/plan/${run.id}`}>
            <div>
              <h3>{label}</h3>
              <time dateTime={run.created_at}>{date.format(new Date(run.created_at))}</time>
              {(recommendation || ratingLabel) && <p>
                {recommendation && <span className="consumer-recommendation-tag">Recommended: {recommendation}</span>}
                {recommendation && ratingLabel && " · "}
                {ratingLabel}
              </p>}
            </div>
            <span className="consumer-library-view">View plan <span className="consumer-view-chevron" aria-hidden="true" /></span>
          </Link>
        </li>;
      })}</ul> : <div className="consumer-empty"><p>You haven’t created a study plan yet.</p></div>}
    </section>
  </ConsumerShell>;
}
