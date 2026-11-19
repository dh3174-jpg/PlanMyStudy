import ConsumerPlanLibrary from "@/components/consumer-plan-library";

export const instant = false;
export const metadata = { title: "Favorite Plans | PlanMyStudy" };

export default function FavoritesPage() {
  return <ConsumerPlanLibrary favoritesOnly />;
}
