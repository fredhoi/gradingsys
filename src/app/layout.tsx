import type { Metadata } from "next";
import type { ReactNode } from "react";
import {
  Plus_Jakarta_Sans,
  Noto_Sans_TC,
  JetBrains_Mono,
} from "next/font/google";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const notoSansTC = Noto_Sans_TC({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto-tc",
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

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
    <html
      lang="zh-Hant"
      className={`${plusJakartaSans.variable} ${notoSansTC.variable} ${jetBrainsMono.variable}`}
    >
      <body className="antialiased font-sans bg-[var(--surface-canvas)] text-[var(--ink-primary)]">
        {children}
      </body>
    </html>
  );
}
