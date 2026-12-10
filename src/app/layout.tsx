import "./globals.css";
import type { ReactNode } from "react";

export const metadata = { title: "Performance Easy", description: "Auto-discover, design and run web performance tests" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header><a href="/">⚡ Performance Easy</a></header>
        <main>{children}</main>
      </body>
    </html>
  );
}
