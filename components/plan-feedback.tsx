"use client";

import { useState, useTransition } from "react";
import { savePlanRating } from "@/app/feedback-actions";
import type { PlanRating } from "@/lib/plan-feedback";

const options = [
  { value: "helpful", label: "👍 Helpful" },
  { value: "needs_improvement", label: "👎 Needs improvement" },
] as const;

export default function PlanFeedback({ runId, initialRating, loadFailed }: {
  runId: number;
  initialRating: PlanRating | null;
  loadFailed: boolean;
}) {
  const [rating, setRating] = useState(initialRating);
  const [status, setStatus] = useState<"saved" | "updated" | "error" | "load-error" | null>(loadFailed ? "load-error" : null);
  const [pending, startTransition] = useTransition();

  function vote(value: PlanRating) {
    startTransition(async () => {
      try {
        const result = await savePlanRating(runId, value);
        if (result !== "error") setRating(value);
        setStatus(result);
      } catch {
        setStatus("error");
      }
    });
  }

  return <section className="consumer-feedback" aria-labelledby="feedback-title">
    <h2 id="feedback-title">Was this plan helpful?</h2>
    <p id="feedback-status" role="status">
      {pending ? "Saving your feedback…" :
        status === "saved" ? "Thanks — your feedback was saved." :
        status === "updated" ? "Thanks — your feedback was updated." :
        status === "error" ? "We couldn’t save your feedback. Please try again." :
        status === "load-error" ? "We couldn’t load your feedback. You can try voting again." :
        "Your feedback helps improve future study plans."}
    </p>
    <div aria-busy={pending}>
      {options.map(({ value, label }) => (
        <button key={value} type="button" data-rating={value} aria-pressed={rating === value}
          aria-describedby="feedback-status" aria-disabled={pending} onClick={() => { if (!pending) vote(value); }}>
          {label} {rating === value && <span aria-hidden="true">✓</span>}
        </button>
      ))}
    </div>
  </section>;
}
