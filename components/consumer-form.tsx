"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import Link from "next/link";
import { generateConsumerPlan } from "@/app/consumer-actions";
import ConsumerStudyFields from "@/components/consumer-study-fields";

export default function ConsumerForm() {
  const [state, action, pending] = useActionState(generateConsumerPlan, { error: null });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    // Keep the entered fields populated if generation returns an error.
    const inputs = new FormData(event.currentTarget);
    startTransition(() => action(inputs));
  }

  return <form action={action} onSubmit={submit} className="consumer-form" aria-busy={pending}>
    <fieldset disabled={pending}>
      <ConsumerStudyFields />
    </fieldset>
    {pending && <div role="status" className="generation-status"><strong>Building your study plan…</strong><p>This may take a few minutes. Keep this page open while we generate and save your plan.</p></div>}
    {!pending && state.error && <p role="alert" className="alert">{state.error}</p>}
    <button className="consumer-primary" disabled={pending} type="submit">{pending ? "Generating…" : "Generate my study plan"}</button>
    <p className="consumer-field-help">If your connection is interrupted, <Link href="/home">check your recent plans</Link> before trying again.</p>
  </form>;
}
