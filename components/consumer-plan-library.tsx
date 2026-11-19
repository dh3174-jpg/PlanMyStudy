import Link from "next/link";
import { connection } from "next/server";
import { requireUser } from "@/lib/auth";
import { listConsumerPlans } from "@/lib/consumer-plan-list";
import ConsumerShell from "@/components/consumer-shell";

const planLabels: Record<string, string> = {
  balanced: "Balanced Plan",
  intensive: "Intensive Plan",
  flexible: "Flexible Plan",
};
const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" });

export default async function ConsumerPlanLibrary({ favoritesOnly = false }: { favoritesOnly?: boolean }) {
  await connection();
  const { supabase, user } = await requireUser();
  const result = await listConsumerPlans(supabase, user.id, favoritesOnly).catch(() => null);
  const title = favoritesOnly ? "Favorite Plans" : "Plan History";

  return <ConsumerShell>
    <section className="consumer-library">
      <div className="consumer-page-heading">
        <h1>{title}</h1>
        <p>{favoritesOnly ? "Study plans you’ve starred for later." : "Revisit any study plan you’ve generated."}</p>
      </div>
      {!result ? <p role="alert" className="alert">{favoritesOnly
        ? "Your favorites couldn’t be loaded. Please try again."
        : "Your plan history couldn’t be loaded. Please try again."}</p> : <>
        {result.metadataUnavailable && <p role="status">Some ratings or favorite states are unavailable.</p>}
        {result.plans.length ? <ul className="consumer-library-list">
          {result.plans.map(plan => <li key={plan.id}>
            <Link className="consumer-library-card" href={`/plan/${plan.id}`}>
              <div>
                <h2>{plan.course?.trim() || "Study plan"}</h2>
                <time dateTime={plan.created_at}>{date.format(new Date(plan.created_at))}</time>
                <ul className="consumer-library-meta">
                  <li>{plan.recommended_type && Object.hasOwn(planLabels, plan.recommended_type)
                    ? <span className="consumer-recommendation-tag">Recommended: {planLabels[plan.recommended_type]}</span>
                    : "Recommendation unavailable"}</li>
                  {plan.rating && <li>{plan.rating === "helpful" ? "👍 Helpful" : "👎 Needs improvement"}</li>}
                  {plan.favorite !== null && <li>
                    <span className={plan.favorite ? "consumer-favorite-star is-favorite" : undefined} aria-hidden="true">{plan.favorite ? "★" : "☆"}</span>
                    {" "}{plan.favorite ? "Favorited" : "Not favorited"}
                  </li>}
                </ul>
              </div>
              <span className="consumer-library-view">View plan →</span>
            </Link>
          </li>)}
        </ul> : <div className="consumer-empty">
          <p>{favoritesOnly ? "You haven’t favorited a plan yet." : "You haven’t created a study plan yet."}</p>
          <Link className="consumer-back" href={favoritesOnly ? "/plans" : "/create"}>
            {favoritesOnly ? "View plan history →" : "Create a plan →"}
          </Link>
        </div>}
      </>}
    </section>
  </ConsumerShell>;
}
