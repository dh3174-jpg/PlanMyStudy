import { useId } from "react";
import { isConsumerExamDate, productiveTimes, type ConsumerFields } from "@/lib/consumer-inputs";

export default function ConsumerStudyFields({ values }: { values?: ConsumerFields }) {
  const id = useId();
  const fieldId = (name: string) => `${id}-${name}`;
  const legacyDate = Boolean(values?.examDate && !isConsumerExamDate(values.examDate));

  return <>
    <label htmlFor={fieldId("courses")}>What are you studying?</label>
    <input required maxLength={6000} id={fieldId("courses")} name="courses" defaultValue={values?.courses} placeholder="Intermediate Macroeconomics Midterm" />
    <label htmlFor={fieldId("examDate")}>When is your exam?</label>
    <input required type={legacyDate ? "text" : "date"} pattern={legacyDate ? "[0-9]{4}-[0-9]{2}-[0-9]{2}" : undefined} aria-describedby={legacyDate ? fieldId("exam-date-help") : undefined} id={fieldId("examDate")} name="examDate" defaultValue={values?.examDate} />
    {legacyDate && <p id={fieldId("exam-date-help")} className="consumer-field-help">Enter a single exam date as YYYY-MM-DD.</p>}
    <label htmlFor={fieldId("availability")}>When can you study?</label>
    <p id={fieldId("availability-help")} className="consumer-field-help">Include dates or days and start/end times. Small windows count, too.</p>
    <textarea required maxLength={6000} rows={3} id={fieldId("availability")} name="availability" defaultValue={values?.availability} aria-describedby={fieldId("availability-help")} placeholder="Thursday 6–9 PM, Friday 2–5 PM, Saturday morning" />
    <label htmlFor={fieldId("topics")}>What topics are on the exam?</label>
    <textarea required maxLength={4000} rows={3} id={fieldId("topics")} name="topics" defaultValue={values?.topics} placeholder="Chapters 4–6: inflation, unemployment, and monetary policy" />
    <label htmlFor={fieldId("hardestSubjects")}>What feels hardest?</label>
    <textarea required maxLength={6000} rows={3} id={fieldId("hardestSubjects")} name="hardestSubjects" defaultValue={values?.hardestSubjects} placeholder="I struggle with interpreting monetary policy graphs." />
    <label htmlFor={fieldId("productiveTime")}>When are you most productive?</label>
    <select id={fieldId("productiveTime")} name="productiveTime" defaultValue={values?.productiveTime ?? "No preference"}>{productiveTimes.map(time => <option key={time}>{time}</option>)}</select>
    <details open={values?.constraints ? true : undefined}><summary>Anything else we should keep in mind? (optional)</summary>
      <label htmlFor={fieldId("constraints")}>Additional constraints</label>
      <textarea maxLength={1500} rows={2} id={fieldId("constraints")} name="constraints" defaultValue={values?.constraints} placeholder="Include short breaks; keep Friday free." />
    </details>
  </>;
}
