import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource/b612/latin-400.css";
import "@fontsource/b612/latin-700.css";
import "@fontsource-variable/jost";
import "./globals.css";
import { Shell } from "../components/Shell.tsx";
import { THEME_SCRIPT } from "../lib/theme.ts";

export const metadata: Metadata = {
  title: { default: "Heavy Haul Quotes", template: "%s | Heavy Haul Quotes" },
  description: "Turns a customer's email into a checked price quote for an oversize or overweight load in Ontario.",
};
export const viewport: Viewport = { themeColor: "#101010" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    // The script below may add the light mode before React starts, so the two versions of this tag can differ.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
