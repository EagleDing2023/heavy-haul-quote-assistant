import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";
// Set only for team mode, where staff share one Supabase database.
const team = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

// Tells the browser to run and load only this app's own files.
const rules = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src 'self'${team ? ` ${team}` : ""}`,
  // The spreadsheet reader works in a background worker.
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
];

const config: NextConfig = {
  poweredByHeader: false,
  // The browser tests build a second copy with team mode on.
  distDir: process.env.BUILD_FOLDER || ".next",
  serverExternalPackages: ["imapflow"],
  turbopack: { rules: { "*.css": { loaders: ["@tailwindcss/turbopack"] } } },
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "Content-Security-Policy", value: rules.join("; ") },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
};
export default config;
