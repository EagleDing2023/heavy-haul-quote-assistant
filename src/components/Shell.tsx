"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AppProvider, useApp } from "./AppProvider.tsx";
import { ThemeSwitch } from "./ThemeSwitch.tsx";
import type { Store } from "../lib/store/store.ts";
import { TEAM } from "../lib/store/teamSettings.ts";

const PAGES = [["/", "Inbox"], ["/quotes", "Quotes"], ["/past-jobs", "Past jobs"], ["/rates", "Rates"], ["/how-it-works", "How it works"]] as const;

function Header({ right }: { right?: ReactNode }) {
  const path = usePathname();
  return (
    <header className="always-dark border-b border-line bg-page">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-yellow focus:px-4 focus:py-2 focus:text-ink">Skip to content</a>
      <div className="flex flex-wrap items-center gap-x-4 px-4 lg:gap-x-10 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5 py-3.5 font-head text-lg font-bold sm:gap-3 sm:text-xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" width={30} height={30} />
          Heavy Haul Quotes
        </Link>
        <nav aria-label="Main" className="order-last -mx-4 flex w-screen [scrollbar-width:none] gap-5 overflow-x-auto px-4 lg:order-none lg:mx-0 lg:w-auto lg:gap-7 lg:px-0">
          {PAGES.map(([href, name]) => {
            const here = href === "/" ? path === "/" : path.startsWith(href);
            return (
              <Link key={href} href={href} aria-current={here ? "page" : undefined} className={`border-b-4 py-2.5 whitespace-nowrap lg:py-4.5 ${here ? "border-yellow text-strong" : "border-transparent text-muted hover:text-accent"}`}>
                {name}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3 sm:gap-6">
          {right}
          <ThemeSwitch />
        </div>
      </div>
    </header>
  );
}

function AiLight() {
  const { status } = useApp();
  if (status === null) return null;
  const { ready, model, where, problem } = status.ai;
  return (
    <p className="flex items-center gap-2 text-sm text-muted" title={problem ?? undefined}>
      <span className={`size-2.5 ${ready ? "bg-good" : "border border-edge"}`} aria-hidden="true" />
      <span>{ready ? <>AI on<span className="hidden sm:inline">, {where}</span><span className="hidden xl:inline"> ({model})</span></> : model ? "AI is off" : <>Recorded<span className="hidden sm:inline"> AI answers</span></>}</span>
    </p>
  );
}

function ExampleBanner() {
  const { data } = useApp();
  const path = usePathname();
  const rates = data.settings.usingExampleRates;
  const jobs = data.usingExampleJobs;
  if (!rates && !jobs) return null;
  return (
    <aside aria-label="Example data" className="flex items-stretch border-b border-line bg-panel">
      <div className="hazard w-4 shrink-0 lg:w-8" aria-hidden="true" />
      <p className="px-4 py-2">
        Prices here are examples. {rates && <>Add your own <Link href="/rates" className="link">rates</Link>{jobs ? " and " : " to get real ones."}</>}
        {jobs && <>{!rates && "Add your own "}<Link href="/past-jobs" className="link">past jobs</Link> to get real ones.</>}
        {path !== "/how-it-works" && <> New here? <Link href="/how-it-works" className="link">Watch the video</Link>.</>}
      </p>
    </aside>
  );
}

// Loaded only in team mode, so everyone else never downloads it.
const Team = dynamic(() => import("./Team.tsx"), { ssr: false, loading: () => LOADING });
const LOADING = <><Header /><p className="p-8 text-muted">Loading…</p></>;

export function Shell({ children }: { children: ReactNode }) {
  const app = (team?: { store: Store; headers: () => Promise<Record<string, string>>; signOut: ReactNode }) => (
    <AppProvider loading={LOADING} store={team?.store} headers={team?.headers}>
      <Header right={<><AiLight />{team?.signOut}</>} />
      <ExampleBanner />
      <main id="main">{children}</main>
    </AppProvider>
  );
  return TEAM ? <Team settings={TEAM} header={<Header />}>{app}</Team> : app();
}
