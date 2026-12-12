import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "多組別才藝比賽實時評分系統",
  description: "公平、隔離、即時同步的多組別才藝比賽評分與結算平台",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="zh-Hant">
      <body className="antialiased font-sans">{children}</body>
    </html>
  );
}
