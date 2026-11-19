"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { generateEditedConsumerPlan } from "@/app/consumer-actions";
import ConsumerStudyFields from "@/components/consumer-study-fields";
import { savedConsumerFields } from "@/lib/consumer-inputs";

export default function PlanStudyDetails({ runId, input, children }: {
  runId: number;
  input: unknown;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  useEffect(() => {
    if (!editing && restoreFocus.current) {
      editButton.current?.focus();
      restoreFocus.current = false;
    }
  }, [editing]);

  return <details className="consumer-input-details">
    <summary>Your original study details</summary>
    <div className="consumer-input-body">
      {editing ? <StudyDetailsEditor runId={runId} input={input} onCancel={() => {
        restoreFocus.current = true;
        setEditing(false);
      }} /> : <>
        {children}
        <button ref={editButton} type="button" className="consumer-edit-details" onClick={() => setEditing(true)}>
          Edit details
        </button>
      </>}
    </div>
  </details>;
}

function StudyDetailsEditor({ runId, input, onCancel }: { runId: number; input: unknown; onCancel: () => void }) {
  const [state, submit, pending] = useActionState(generateEditedConsumerPlan.bind(null, runId), { error: null });
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const course = form.current?.elements.namedItem("courses");
    if (course instanceof HTMLInputElement) course.focus();
  }, []);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    // Keep the native field values if the action reports a validation or generation error.
    const values = new FormData(event.currentTarget);
    startTransition(() => submit(values));
  }

  return <form ref={form} className="consumer-form consumer-edit-form" onSubmit={save} aria-busy={pending}>
    <fieldset disabled={pending}>
      <ConsumerStudyFields values={savedConsumerFields(input)} />
    </fieldset>
    {!pending && state.error && <p role="alert" className="alert">{state.error}</p>}
    <div className="consumer-edit-actions">
      <button className="consumer-regenerate" type="submit" disabled={pending}>Save changes &amp; generate updated plan</button>
      <button type="button" disabled={pending} onClick={onCancel}>Cancel</button>
    </div>
    {pending && <p role="status">Generating updated plan…</p>}
  </form>;
}
