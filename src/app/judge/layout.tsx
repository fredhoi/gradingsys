import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./judge.css";

export const metadata: Metadata = {
  title: "評審實時評分系統 | 多組別才藝比賽",
  description: "行動裝置優先之多組別才藝比賽評審評分介面",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "評審評分",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FFB300",
};

export default function JudgeLayout({ children }: { children: ReactNode }) {
  return (
    <div
      data-theme="judge"
      className="min-h-dvh bg-[var(--surface-canvas)] text-[var(--ink-primary)] antialiased selection:bg-amber-100 selection:text-amber-950"
    >
      {children}
    </div>
  );
}
