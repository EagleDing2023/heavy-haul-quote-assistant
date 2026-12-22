"use client";
// Brings in a company's own spreadsheet of past jobs. The app guesses the columns, and a person can correct it before anything is saved.
import { useMemo, useState } from "react";
import { useApp } from "./AppProvider.tsx";
import { Button, Heading, Icon, Notice } from "./ui.tsx";
import { formatCents } from "../lib/cost.ts";
import { readTable, saveTable } from "../lib/excel.ts";
import { FEWEST_JOBS } from "../lib/pastJobs.ts";
import { COLUMNS, findHeadingRow, guessColumns, guessUnit, toPastJobs, UNITS, type Cell, type Mapping, type Units } from "../lib/spreadsheet.ts";
import type { PastJob } from "../lib/types.ts";

interface Sheet {
  name: string;
  table: Cell[][];
  headingRow: number;
}

export function ImportJobs() {
  const { data, change, toast } = useApp();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  /** Only the units a person changed. */
  const [units, setUnits] = useState<Units>({});
  const [error, setError] = useState<string | null>(null);

  const open = async (file: File) => {
    setError(null);
    setSheet(null);
    try {
      const table = await readTable(file);
      const headingRow = findHeadingRow(table);
      if (table.length < headingRow + 2) return setError("This file has no rows of jobs in it.");
      setSheet({ name: file.name, table, headingRow });
      setMapping(guessColumns(table[headingRow]!));
      setUnits({});
    } catch {
      setError("This file could not be read. Save it as .xlsx or .csv and try again.");
    }
  };

  const result = useMemo(() => (sheet ? toPastJobs(sheet.table, mapping, sheet.headingRow, units) : null), [sheet, mapping, units]);
  const missing = COLUMNS.filter((c) => c.needed && mapping[c.key] === undefined);
  const headings = sheet?.table[sheet.headingRow] ?? [];

  const save = (jobs: PastJob[], add: boolean) => {
    const before = data;
    change((d) => ({ ...d, pastJobs: add ? [...jobs, ...d.pastJobs.filter((j) => !jobs.some((n) => n.id === j.id))] : jobs, usingExampleJobs: false }));
    setSheet(null);
    toast(`${jobs.length} jobs imported.`, () => change((d) => ({ ...d, pastJobs: before.pastJobs, usingExampleJobs: before.usingExampleJobs })));
  };
  const template = () =>
    saveTable("past-jobs-template.xlsx", [
      { name: "Date", width: 12, value: (j: PastJob) => j.date }, { name: "Customer", width: 22, value: (j) => j.customer }, { name: "Pickup", width: 22, value: (j) => j.pickup }, { name: "Delivery", width: 22, value: (j) => j.delivery },
      { name: "Distance (km)", width: 14, value: (j) => j.km }, { name: "Length (m)", width: 11, value: (j) => j.lengthM }, { name: "Width (m)", width: 11, value: (j) => j.widthM }, { name: "Height (m)", width: 11, value: (j) => j.heightM },
      { name: "Weight (kg)", width: 12, value: (j) => j.weightKg }, { name: "Price", width: 12, value: (j) => j.priceCents / 100, format: "#,##0.00" }, { name: "Outcome", width: 10, value: (j) => (j.outcome === "lost" ? "Lost" : "Done") },
    ], data.pastJobs).catch(() => toast("The file could not be made. Try again."));

  return (
    <section aria-labelledby="import">
      <Heading id="import">Import your past jobs</Heading>
      <p className="mt-4 max-w-prose">Use any spreadsheet that has the distance, width, weight and price of each job. {FEWEST_JOBS} finished jobs is the least that works, and more is better.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="cut inline-flex min-h-11 cursor-pointer items-center gap-2 bg-yellow px-5 font-bold text-ink hover:bg-press has-focus-visible:outline-2 has-focus-visible:-outline-offset-4 has-focus-visible:outline-ink">
          <Icon name="file" />Choose a spreadsheet
          <input type="file" accept=".xlsx,.csv" className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void open(file); }} />
        </label>
        <Button icon="down" onClick={() => void template()}>Download these jobs as a template</Button>
      </div>
      {error && <p role="alert" className="mt-4 flex gap-2 text-bad"><Icon name="alert" className="mt-1" />{error}</p>}

      {sheet && result && (
        <div className="mt-6 border border-line bg-panel p-4 sm:p-6">
          <p className="font-bold">{sheet.name}</p>
          <p className="mt-1 text-muted">Check that each detail points to the right column.</p>
          <div className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">
            {COLUMNS.map((c) => {
              const at = mapping[c.key];
              const guess = at === undefined ? null : guessUnit(c.key, headings[at]);
              const picked = units[c.key];
              return (
                <div key={c.key}>
                  <label htmlFor={`column-${c.key}`} className="mb-1 block text-muted">{c.label}{c.needed ? "" : " (optional)"}</label>
                  <select
                    id={`column-${c.key}`} className={`field ${c.needed && at === undefined ? "border-warn" : ""}`} value={at ?? ""}
                    onChange={(e) => {
                      setMapping(({ [c.key]: _old, ...rest }) => (e.target.value === "" ? rest : { ...rest, [c.key]: Number(e.target.value) }));
                      setUnits(({ [c.key]: _old, ...rest }) => rest);
                    }}
                  >
                    <option value="">Not in this file</option>
                    {headings.map((h, i) => <option key={i} value={i}>{String(h ?? "").trim() || `Column ${i + 1}`}</option>)}
                  </select>
                  {guess && (
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-sm text-muted">
                      Read as
                      <select aria-label={`Unit of ${c.label.toLowerCase()}`} className="field min-h-8 w-auto px-1.5 py-0" value={picked ?? guess.unit} onChange={(e) => setUnits((all) => ({ ...all, [c.key]: e.target.value }))}>
                        {Object.keys(UNITS[c.key]!).map((u) => <option key={u}>{u}</option>)}
                      </select>
                      {!guess.sure && picked === undefined && <span className="text-warn">Is this right?</span>}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-6 space-y-3" role="status">
            {missing.length > 0 ? (
              <Notice tone="warn">Pick a column for: {missing.map((c) => c.label.toLowerCase()).join(", ")}.</Notice>
            ) : (
              <p><b>{result.jobs.length} jobs are ready.</b>{result.jobs[0] && <span className="text-muted"> The first one: {[result.jobs[0].pickup, result.jobs[0].delivery].filter(Boolean).join(" to ") || "a job"}, {Math.round(result.jobs[0].km)} km, {result.jobs[0].widthM.toFixed(2)} m wide, {Math.round(result.jobs[0].weightKg).toLocaleString("en-CA")} kg, {formatCents(result.jobs[0].priceCents)}.</span>}</p>
            )}
            {missing.length === 0 && result.problems.length > 0 && (
              <details>
                <summary className="text-warn">{result.problems.length} {result.problems.length === 1 ? "row" : "rows"} will be left out</summary>
                <ul className="mt-2 max-h-48 list-disc overflow-y-auto pl-5">{result.problems.map((p) => <li key={p.row}>Row {p.row}: {p.text}</li>)}</ul>
              </details>
            )}
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button look="main" disabled={missing.length > 0 || result.jobs.length === 0} onClick={() => save(result.jobs, false)}>{data.usingExampleJobs ? "Replace the examples" : "Replace all past jobs"}</Button>
            {!data.usingExampleJobs && <Button disabled={missing.length > 0 || result.jobs.length === 0} onClick={() => save(result.jobs, true)}>Add to past jobs</Button>}
            <Button look="quiet" onClick={() => setSheet(null)}>Cancel</Button>
          </div>
        </div>
      )}
    </section>
  );
}
