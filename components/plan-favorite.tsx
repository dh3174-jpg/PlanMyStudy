"use client";

import { useState, useTransition } from "react";
import { setPlanFavorite } from "@/app/favorite-actions";

export default function PlanFavorite({ runId, initialFavorite }: {
  runId: number;
  initialFavorite: boolean | null;
}) {
  const [favorite, setFavorite] = useState(initialFavorite);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  function toggleFavorite() {
    if (pending) return;
    const next = !favorite;
    setFailed(false);
    startTransition(async () => {
      try {
        if (await setPlanFavorite(runId, next)) {
          setFavorite(next);
          return;
        }
      } catch {
        // Keep the last confirmed state when the request fails.
      }
      setFailed(true);
    });
  }

  return <div className="consumer-favorite-control">
    <button type="button" className="consumer-favorite-button" aria-pressed={favorite ?? undefined}
      aria-disabled={pending} onClick={toggleFavorite}>
      <span className="consumer-favorite-star" aria-hidden="true">{favorite ? "★" : "☆"}</span>
      {favorite ? "Favorited" : "Add to favorites"}
    </button>
    {pending && <p role="status">Updating favorites…</p>}
    {failed && <p role="alert">We couldn’t update your favorites. Please try again.</p>}
    {!failed && !pending && favorite === null && <p role="status">Favorite status is unavailable.</p>}
  </div>;
}
