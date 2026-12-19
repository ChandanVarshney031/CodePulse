"use client";

import { useEffect } from "react";
import { ErrorCard } from "@/components/feedback/error-card";

interface SegmentErrorProps {
  error: Error & { digest?: string };
  reset?: () => void;
  retry?: () => void;
}

export default function ChallengesError({ error, reset, retry }: SegmentErrorProps) {
  useEffect(() => {
    console.error("Challenges route error:", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center p-4">
      <ErrorCard
        error={error}
        reset={retry ?? reset ?? (() => {})}
        title="Challenges Unavailable"
        message="Unable to load coding challenges right now. Please try again."
        showDashboardLink={true}
      />
    </div>
  );
}
