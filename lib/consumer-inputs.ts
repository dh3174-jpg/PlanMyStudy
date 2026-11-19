import { validateInputs, type StudyInputs } from "@/lib/study-plan";

const topicsPrefix = "Exam topics/material:\n";
const constraintsSeparator = "\n\nAdditional constraints:\n";
export const productiveTimes = ["Morning", "Afternoon", "Evening", "No preference"] as const;

export type ConsumerFields = {
  courses: string;
  examDate: string;
  availability: string;
  topics: string;
  hardestSubjects: string;
  productiveTime: StudyInputs["productiveTime"];
  constraints: string;
};

export function savedConsumerFields(input: unknown): ConsumerFields {
  const fields = input && typeof input === "object" && !Array.isArray(input)
    ? input as Record<string, unknown> : {};
  const read = (key: string) => typeof fields[key] === "string" ? fields[key] : "";
  const notes = read("notes");
  const labeled = notes.startsWith(topicsPrefix);
  const material = labeled ? notes.slice(topicsPrefix.length) : notes;
  const separator = labeled ? material.indexOf(constraintsSeparator) : -1;
  return {
    courses: read("courses"),
    examDate: read("examDates"),
    availability: read("availability"),
    topics: separator < 0 ? material : material.slice(0, separator),
    hardestSubjects: read("hardestSubjects"),
    productiveTime: productiveTimes.find(time => time === read("productiveTime")) ?? "No preference",
    constraints: separator < 0 ? "" : material.slice(separator + constraintsSeparator.length),
  };
}

export function isConsumerExamDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
}

export function normalizeConsumerInputs(form: FormData): StudyInputs {
  const field = (name: string, label: string, required = true, max = 6000) => {
    const value = form.get(name) ?? (required ? null : "");
    if (typeof value !== "string" || (required && !value.trim()) || value.length > max) {
      throw new Error(`${label} ${required ? "is required and" : ""} must be at most ${max.toLocaleString("en-US")} characters.`);
    }
    return value.trim();
  };
  const examDate = field("examDate", "Exam date");
  if (!isConsumerExamDate(examDate)) {
    throw new Error("Choose a valid exam date.");
  }
  const topics = field("topics", "Exam topics", true, 4000);
  const constraints = field("constraints", "Additional constraints", false, 1500);
  return validateInputs({
    courses: field("courses", "Course or exam"), examDates: examDate,
    availability: field("availability", "Study windows"),
    hardestSubjects: field("hardestSubjects", "Hardest topics"),
    productiveTime: field("productiveTime", "Preferred study time"),
    notes: `${topicsPrefix}${topics}${constraints ? constraintsSeparator + constraints : ""}`,
  });
}
