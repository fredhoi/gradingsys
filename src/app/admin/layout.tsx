import type { Metadata } from "next";
import "./admin.css";

export const metadata: Metadata = {
  title: "管理後台 — 多組別才藝比賽實時評分系統",
  description:
    "多組別才藝比賽管理員控制中心：CSV 匯入、統一權重配置、匿名評審派發、即時監控與結算",
};

export default function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div
      data-theme="admin"
      className="min-h-screen antialiased bg-[var(--surface-canvas)] text-[var(--ink-primary)]"
    >
      {children}
    </div>
  );
}
