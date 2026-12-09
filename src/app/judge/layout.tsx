import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./judge.css";

export const metadata: Metadata = {
  title: "評審實時評分系統 | 多組別才藝比賽",
  description: "行動裝置優先之多組別才藝比賽評審評分介面",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function JudgeLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 antialiased selection:bg-indigo-100 selection:text-indigo-900">
      {children}
    </div>
  );
}
