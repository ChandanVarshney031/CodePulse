"use client";

import { useEffect } from "react";
import { ErrorCard } from "@/components/feedback/error-card";

interface SegmentErrorProps {
  error: Error & { digest?: string };
  reset?: () => void;
  retry?: () => void;
}

export default function GuildMapError({ error, reset, retry }: SegmentErrorProps) {
  useEffect(() => {
    console.error("Guild Territory Map route error:", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center p-4">
      <ErrorCard
        error={error}
        reset={retry ?? reset ?? (() => {})}
        title="Guild Territory Map Unavailable"
        message="Unable to load the guild territory map right now. Please try again."
        showDashboardLink={true}
      />
    </div>
  );
}
