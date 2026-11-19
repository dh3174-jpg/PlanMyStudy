import ConsumerBackHome from "@/components/consumer-back-home";
import { connection } from "next/server";
import { requireUser } from "@/lib/auth";
import ConsumerShell from "@/components/consumer-shell";
import ConsumerForm from "@/components/consumer-form";

export const instant = false;
export const maxDuration = 300;
export const metadata = { title: "Create a study plan | PlanMyStudy" };
export default async function CreatePlan() {
  await connection();
  await requireUser();
  return <ConsumerShell><ConsumerBackHome />
    <section className="consumer-page-heading"><h1>Create a study plan</h1><p>Share a few details about your exam. We’ll help you decide what to focus on and when.</p></section>
    <ConsumerForm />
  </ConsumerShell>;
}
