"use client";

import { useEffect } from "react";
import { ErrorCard } from "@/components/feedback/error-card";

interface SegmentErrorProps {
  error: Error & { digest?: string };
  reset?: () => void;
  retry?: () => void;
}

export default function AdminDisputesError({ error, reset, retry }: SegmentErrorProps) {
  useEffect(() => {
    console.error("Admin Disputes route error:", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center p-4">
      <ErrorCard
        error={error}
        reset={retry ?? reset ?? (() => {})}
        title="Dispute Adjudication Unavailable"
        message="Unable to load match dispute telemetry right now. Please try again."
        showDashboardLink={true}
      />
    </div>
  );
}
