import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import OrgBadge from "@/components/OrgBadge";
import OrgGate from "@/components/OrgGate";
import PwaRegister from "@/components/PwaRegister";

export const metadata: Metadata = {
  title: "Performance Easy",
  description: "Auto-discover, design and run web and API performance tests",
  appleWebApp: { capable: true, title: "PerfEasy", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
};
export const viewport: Viewport = { themeColor: "#0f172a", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header><a className="brand" href="/"><span>⚡</span>Performance Easy</a><nav><a href="/">Projects</a><a href="https://nipuna05.github.io/PerfomanceEasy/" target="_blank" rel="noopener noreferrer" title="Video tour, downloads and the quick start guide">Help &amp; tour ↗</a></nav><div className="spacer" /><OrgBadge /><PwaRegister /></header>
        <main><OrgGate>{children}</OrgGate></main>
      </body>
    </html>
  );
}
