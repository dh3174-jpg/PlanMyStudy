import ConsumerBackHome from "@/components/consumer-back-home";
import ConsumerShell from "@/components/consumer-shell";
export default function PlanNotFound() {
  return <ConsumerShell><h1>Plan not found</h1><p>This plan may be unavailable or belong to another account.</p><ConsumerBackHome /></ConsumerShell>;
}
