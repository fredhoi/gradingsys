import React, { Suspense } from "react";
import { JudgeWorkspace } from "@/components/judge/JudgeWorkspace";

export default function JudgePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-white">
          <div className="h-16 bg-[#FFB300]" />
          <div className="max-w-3xl mx-auto px-4 py-6 space-y-4 animate-pulse">
            <div className="h-24 rounded-xl bg-[#F3F4F6]" />
            <div className="h-20 rounded-xl bg-[#F3F4F6]" />
            <div className="h-20 rounded-xl bg-[#F3F4F6]" />
          </div>
        </div>
      }
    >
      <JudgeWorkspace />
    </Suspense>
  );
}
