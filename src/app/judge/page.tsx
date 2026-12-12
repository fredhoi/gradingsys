import React, { Suspense } from "react";
import { JudgeWorkspace } from "@/components/judge/JudgeWorkspace";
import { Skeleton } from "@/components/ui/Skeleton";

export default function JudgePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--surface-canvas)]">
          <div className="h-16 bg-[var(--judge-accent)]" />
          <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        </div>
      }
    >
      <JudgeWorkspace />
    </Suspense>
  );
}
