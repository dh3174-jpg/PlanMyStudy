"use client";

import { useEffect, useRef, useState } from "react";
import PlanStudyDetails from "@/components/plan-study-details";
import { isStudyOutput, planKeys } from "@/lib/study-plan";
import type { Run } from "@/lib/types";

const planLabels = { balanced: "Balanced Plan", intensive: "Intensive Plan", flexible: "Flexible Plan" };

export const runDate = (value: string) => new Date(value).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" });
export function runInput(run: Run, key: string): string {
  const data = run.input_data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return "";
  const value = (data as Record<string, unknown>)[key];
  return typeof value === "string" ? value : "";
}
export default function RunViewer({ run, chainName, latest = false, consumer = false, onClose, closeLabel = "Close run" }: {
  run: Run; chainName: string; latest?: boolean; consumer?: boolean; onClose?: () => void; closeLabel?: string;
}) {
  const article = useRef<HTMLElement>(null);
  const opened = !!onClose;
  useEffect(() => { if (opened) article.current?.focus({ preventScroll: true }); }, [run.id, opened]);
  const [tab, setTab] = useState("Output");
  const output = run.output_data;
  const structured = isStudyOutput(output);
  const priorityTopics = structured && output.priorityTopics?.length ? output.priorityTopics : [];
  if (consumer) return <article className="consumer-plan">
    {structured ? <>
      <section className="consumer-recommended">
        <span className="consumer-recommendation-label"><span aria-hidden="true">★</span> Recommended for you</span>
        <h2>{planLabels[output.recommendedPlan]}</h2>
        <p>{output[output.recommendedPlan].summary}</p>
        <h3>Priority topics</h3>
        {priorityTopics.length
          ? <ul>{priorityTopics.map((topic, index) => <li key={index}>{topic}</li>)}</ul>
          : <p>{runInput(run, "hardestSubjects") || "See the scheduled activities for your study priorities."}</p>}
        <h3>Study schedule</h3>
        <PlanSchedule plan={output[output.recommendedPlan]} />
      </section>
      <section className="consumer-reason"><h2>Why this plan fits</h2><p>{output.recommendationReason}</p></section>
      <section className="consumer-alternatives" aria-labelledby="compare-plans">
        <h2 id="compare-plans">Compare other options</h2>
        {planKeys.filter(key => key !== output.recommendedPlan).map(key => {
          const plan = output[key];
          return <section className="consumer-alternative" data-plan-type={key} key={key}>
            <h3>{planLabels[key]}</h3>
            <p>{plan.summary}</p>
            <PlanSchedule plan={plan} />
          </section>;
        })}
      </section>
    </> : <><p>This saved plan uses an earlier format.</p><pre className="data-view">{typeof output === "string" ? output : JSON.stringify(output, null, 2)}</pre></>}
    <PlanStudyDetails key={run.id} runId={run.id} input={run.input_data}>
      <dl className="details run-details">
        {[["Exam", "courses"], ["Exam date", "examDates"], ["Hardest topics", "hardestSubjects"], ["Study windows", "availability"], ["Preferred time", "productiveTime"], ["Topics and constraints", "notes"]].map(([label, key]) => <div key={key}><dt>{label}</dt><dd>{runInput(run, key) || "Not provided"}</dd></div>)}
      </dl>
      <p className="consumer-field-help">Generated {runDate(run.created_at)} ET</p>
    </PlanStudyDetails>
  </article>;
  return <article tabIndex={-1} ref={article} className="run-output" aria-label={`Generated output for run ${run.id}`}>
    <div className="section-heading"><div><span className="pill">{latest ? "LATEST SAVED RUN" : `SAVED RUN #${run.id}`}</span><h3>Generated Output</h3><p className="muted">{chainName} · {runDate(run.created_at)} ET</p></div>{onClose && <button onClick={onClose}>{closeLabel}</button>}</div>
    <div className="tabs" role="tablist" aria-label={`Run ${run.id} sections`}>{["Output", "Run Details"].map(item => <button key={item} role="tab" aria-selected={tab === item} onClick={() => setTab(item)}>{item}</button>)}</div>
    <div role="tabpanel">
      {tab === "Run Details" ? <dl className="details run-details">
        {[["Courses", "courses"], ["Exam dates", "examDates"], ["Hardest subjects", "hardestSubjects"], ["Availability", "availability"], ["Productive time", "productiveTime"], ["Notes", "notes"]].map(([label, key]) => <div key={key}><dt>{label}</dt><dd>{runInput(run, key) || "Not provided"}</dd></div>)}
        <div><dt>Chain used</dt><dd>{runInput(run, "chainName") || chainName} (#{run.prompt_chain_id})</dd></div><div><dt>Generated</dt><dd>{runDate(run.created_at)} ET</dd></div>
      </dl> : structured ? <>
        <section className="recommendation"><span className="recommended-badge">RECOMMENDED</span><h3>Recommended Study Plan</h3><h4>{output[output.recommendedPlan].title}</h4><p>{output[output.recommendedPlan].summary}</p></section>
        <div className="study-plans">{planKeys.map(key => <section className={`study-plan ${key === output.recommendedPlan ? "recommended-plan" : ""}`} key={key}>
          <div className="section-heading"><h3>{{ balanced: "Balanced Plan", intensive: "Intensive Plan", flexible: "Flexible Plan" }[key]}</h3>{key === output.recommendedPlan && <span className="recommended-badge">Recommended</span>}</div>
          <p className="muted">{output[key].summary}</p>
          <PlanSchedule plan={output[key]} />
        </section>)}</div>
        <section className="recommendation-reason"><h3>Why This Plan?</h3><p>{output.recommendationReason}</p></section>
      </> : <><p className="muted">This saved run uses an earlier output format. Its original output is shown below.</p><pre className="data-view">{typeof output === "string" ? output : JSON.stringify(output, null, 2)}</pre></>}
    </div>
  </article>;
}

function PlanSchedule({ plan }: { plan: import("@/lib/study-plan").StudyPlan }) {
  return <ol className="schedule">{plan.schedule.map((slot, index) => <li key={index}><div className="schedule-time"><strong>{slot.day}</strong><span>{slot.time}</span></div><div><strong>{slot.course}</strong><p>{slot.activity}</p></div></li>)}</ol>;
}
