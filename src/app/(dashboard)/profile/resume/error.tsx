"use client";

import { useEffect } from "react";
import { ErrorCard } from "@/components/feedback/error-card";

interface SegmentErrorProps {
  error: Error & { digest?: string };
  reset?: () => void;
  retry?: () => void;
}

export default function ProfileResumeError({ error, reset, retry }: SegmentErrorProps) {
  useEffect(() => {
    console.error("Profile resume route error:", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center p-4">
      <ErrorCard
        error={error}
        reset={retry ?? reset ?? (() => {})}
        title="Resume Builder Unavailable"
        message="Unable to load the verifiable developer resume right now. Please try again."
        showDashboardLink={true}
      />
    </div>
  );
}
