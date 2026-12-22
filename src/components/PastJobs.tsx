"use client";
import { useMemo, useState } from "react";
import { useApp } from "./AppProvider.tsx";
import { ImportJobs } from "./ImportJobs.tsx";
import { JobsChart } from "./JobsChart.tsx";
import { Button, day, Heading, jobSize } from "./ui.tsx";
import { formatCents } from "../lib/cost.ts";
import { checkMethod, FEWEST_JOBS } from "../lib/pastJobs.ts";

const FIRST = 25;

export function PastJobs() {
  const { data } = useApp();
  const [showAll, setShowAll] = useState(false);
  const jobs = useMemo(() => [...data.pastJobs].sort((a, b) => b.date.localeCompare(a.date)), [data.pastJobs]);
  const check = useMemo(() => checkMethod(data.pastJobs), [data.pastJobs]);

  return (
    <div className="space-y-12 px-4 py-8 lg:px-8">
      <div>
        <Heading level={1}>Past jobs</Heading>
        <p className="mt-4 max-w-prose text-muted">{data.usingExampleJobs ? "These jobs are made up. Import your own to compare new quotes with what you really charged." : "New quotes are compared with these jobs."}</p>
      </div>

      {jobs.length > 0 && <JobsChart jobs={jobs} />}

      <section aria-labelledby="check">
        <Heading id="check">How good are the guesses?</Heading>
        {check === null ? (
          <p className="mt-4">Needs at least {FEWEST_JOBS} finished jobs to tell.</p>
        ) : (
          <>
            <p className="mt-4 max-w-prose">The app hides one job, guesses its price from all the others, and does this for every job.</p>
            <dl className="mt-5 grid max-w-3xl gap-6 sm:grid-cols-2">
              <div className="border-l-4 border-yellow pl-4">
                <dd className="font-head text-4xl font-bold">{(check.typicalMiss * 100).toFixed(0)}% off</dd>
                <dt className="mt-1 text-muted">Half of the guesses were closer than this to the real price</dt>
              </div>
              <div className="border-l-4 border-yellow pl-4">
                <dd className="font-head text-4xl font-bold">{check.inside} of {check.jobs}</dd>
                <dt className="mt-1 text-muted">real prices landed inside the range the app gave. The goal is 8 in 10</dt>
              </div>
            </dl>
          </>
        )}
      </section>

      <ImportJobs />

      {jobs.length > 0 && (
        <section aria-labelledby="all-jobs">
          <Heading id="all-jobs">All {jobs.length} jobs</Heading>
          <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Table of all past jobs">
            <table className="w-full text-left">
              <thead className="text-muted"><tr className="border-b border-line [&>th]:py-2 [&>th]:pr-4 [&>th]:font-normal"><th className="max-md:hidden">Date</th><th className="max-md:hidden">Customer</th><th>Route</th><th className="text-right max-md:hidden">km</th><th className="text-right max-md:hidden">Width</th><th className="text-right max-md:hidden">Weight</th><th className="text-right">Price</th><th className="max-md:hidden">Result</th></tr></thead>
              <tbody className="tabular-nums">
                {(showAll ? jobs : jobs.slice(0, FIRST)).map((j) => (
                  <tr key={j.id} className="border-b border-line [&>td]:py-2 [&>td]:pr-4">
                    <td className="whitespace-nowrap max-md:hidden">{day(j.date)}</td><td className="max-md:hidden">{j.customer}</td>
                    <td>{[j.pickup, j.delivery].filter(Boolean).join(" to ")}<span className="block text-sm text-muted md:hidden">{day(j.date)}{j.customer && `, ${j.customer}`}</span><span className="block text-sm text-muted md:hidden">{jobSize(j)}</span></td>
                    <td className="text-right max-md:hidden">{Math.round(j.km).toLocaleString("en-CA")}</td><td className="text-right whitespace-nowrap max-md:hidden">{j.widthM.toFixed(2)} m</td><td className="text-right whitespace-nowrap max-md:hidden">{(j.weightKg / 1000).toFixed(1)} t</td>
                    <td className="text-right">{formatCents(j.priceCents)}{j.outcome === "lost" && <span className="block text-sm text-muted md:hidden">Lost</span>}</td><td className={`max-md:hidden ${j.outcome === "lost" ? "text-muted" : ""}`}>{j.outcome === "lost" ? "Lost" : "Done"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {jobs.length > FIRST && !showAll && <Button className="mt-4" onClick={() => setShowAll(true)}>Show all {jobs.length}</Button>}
        </section>
      )}
    </div>
  );
}
