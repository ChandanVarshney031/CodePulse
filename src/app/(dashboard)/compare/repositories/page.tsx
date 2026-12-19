import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { RepositoryCompareView } from "@/components/compare/repository-compare-view";

export default function CompareRepositoriesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-emerald-500" />
        </div>
      }
    >
      <RepositoryCompareView />
    </Suspense>
  );
}
