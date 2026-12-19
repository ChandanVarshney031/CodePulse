"use client";

import { useEffect } from "react";
import { ErrorCard } from "@/components/feedback/error-card";

interface SegmentErrorProps {
  error: Error & { digest?: string };
  reset?: () => void;
  retry?: () => void;
}

export default function BattleRaidError({ error, reset, retry }: SegmentErrorProps) {
  useEffect(() => {
    console.error("Boss Raid battle route error:", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center p-4">
      <ErrorCard
        error={error}
        reset={retry ?? reset ?? (() => {})}
        title="Boss Raid Arena Unavailable"
        message="Unable to connect to the Boss Raid session right now. Please try again."
        showDashboardLink={true}
      />
    </div>
  );
}
