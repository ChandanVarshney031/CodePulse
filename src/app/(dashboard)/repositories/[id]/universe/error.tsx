"use client";

import { useEffect } from "react";
import { ErrorCard } from "@/components/feedback/error-card";

interface SegmentErrorProps {
  error: Error & { digest?: string };
  reset?: () => void;
  retry?: () => void;
}

export default function RepositoryUniverseError({ error, reset, retry }: SegmentErrorProps) {
  useEffect(() => {
    console.error("3D Universe WebGL route error:", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center p-4">
      <ErrorCard
        error={error}
        reset={retry ?? reset ?? (() => {})}
        title="3D Universe Renderer Error"
        message="Unable to initialize the 3D Universe WebGL view. Please retry or return to the dashboard."
        showDashboardLink={true}
      />
    </div>
  );
}
