// Opens the finished app in a real browser and uses it like a person would.
// "demo" has no AI and no mailbox, like the public site. "live" has a pretend AI and a pretend mailbox.
// "team" has a pretend AI and a pretend Supabase with a real Postgres behind it.
import { defineConfig } from "@playwright/test";
import { DEMO, HELPERS, LIVE, MAIL_PORT, SUPABASE, TEAM } from "./browser-tests/addresses.ts";

/** Set this to test a published copy: SITE=https://example.vercel.app npx playwright test --project=demo */
const SITE = process.env.SITE;
const pretendAi = { AI_PROVIDER: "ollama", AI_MODEL: "pretend-model", OLLAMA_ADDRESS: HELPERS };
const none = { AI_PROVIDER: "", AI_MODEL: "", OPENROUTER_API_KEY: "", MAILBOX_HOST: "", MAILBOX_USER: "", MAILBOX_PASSWORD: "" };
const start = (address: string) => `npx next start -H 127.0.0.1 -p ${new URL(address).port}`;

export default defineConfig({
  testDir: "browser-tests",
  fullyParallel: true,
  workers: 4,
  reporter: "list",
  timeout: 30_000,
  use: {
    ...(process.env.CI ? {} : { channel: "chrome" }),
    viewport: { width: 1440, height: 900 }, locale: "en-CA", timezoneId: "America/Toronto",
    permissions: ["clipboard-read", "clipboard-write"], trace: "retain-on-failure",
  },
  projects: [
    { name: "demo", testIgnore: /live|team/, use: { baseURL: SITE ?? DEMO } },
    { name: "live", testMatch: /live/, fullyParallel: false, use: { baseURL: LIVE } },
    { name: "team", testMatch: /team/, fullyParallel: false, use: { baseURL: TEAM } },
  ],
  webServer: SITE ? [] : [
    { command: "node browser-tests/helpers.ts", url: `${HELPERS}/ready` },
    { command: start(DEMO), url: DEMO, env: none },
    {
      command: start(LIVE), url: LIVE,
      env: { ...none, ...pretendAi, MAILBOX_HOST: "127.0.0.1", MAILBOX_PORT: String(MAIL_PORT), MAILBOX_USER: "testuser", MAILBOX_PASSWORD: "testpass" },
    },
    { command: "node browser-tests/pretend-supabase.ts", url: `${SUPABASE}/ready` },
    {
      // Team mode is decided when the app is built, so this needs its own build.
      command: `npx next build && ${start(TEAM)}`, url: TEAM,
      env: { ...none, ...pretendAi, AI_MODEL: "steady-model", BUILD_FOLDER: ".next-team", NEXT_PUBLIC_SUPABASE_URL: SUPABASE, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "pretend-key" },
    },
  ],
});
