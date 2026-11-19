"use client";

import Link from "next/link";
import { useActionState } from "react";
import { regenerateConsumerPlan } from "@/app/consumer-actions";

export default function PlanNextActions({ runId }: { runId: number }) {
  const [state, action, pending] = useActionState(regenerateConsumerPlan.bind(null, runId), { error: null });

  return <section className="consumer-plan-actions" aria-labelledby="plan-next-heading">
    <h2 id="plan-next-heading">What would you like to do next?</h2>
    <div className="consumer-plan-options">
      <form action={action} aria-busy={pending}>
        <button className="consumer-plan-option consumer-plan-option-repeat" type="submit" disabled={pending}
          aria-labelledby="regenerate-label" aria-describedby="regenerate-help">
          <span className="consumer-plan-option-icon" aria-hidden="true">↻</span>
          <span>
            <strong id="regenerate-label">Generate another version</strong>
            <span id="regenerate-help">Use the same exam details and get a different study plan.</span>
          </span>
        </button>
      </form>
      <Link className="consumer-plan-option consumer-plan-option-fresh" href="/create"
        aria-labelledby="fresh-plan-label" aria-describedby="fresh-plan-help">
        <span className="consumer-plan-option-icon" aria-hidden="true">+</span>
        <span>
          <strong id="fresh-plan-label">Plan for another class</strong>
          <span id="fresh-plan-help">Start fresh with a different course or exam.</span>
        </span>
      </Link>
    </div>
    {pending && <p role="status">Generating another version…</p>}
    {!pending && state.error && <p className="alert" role="alert">{state.error}</p>}
  </section>;
}
