"use client";

import { useEffect } from "react";
import { ErrorCard } from "@/components/feedback/error-card";

interface SegmentErrorProps {
  error: Error & { digest?: string };
  reset?: () => void;
  retry?: () => void;
}

export default function CodeBattleError({ error, reset, retry }: SegmentErrorProps) {
  useEffect(() => {
    console.error("Code Battle arena route error:", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center p-4">
      <ErrorCard
        error={error}
        reset={retry ?? reset ?? (() => {})}
        title="Code Arena Error"
        message="The live coding arena encountered an unexpected error. Click retry to recover."
        showDashboardLink={true}
      />
    </div>
  );
}
