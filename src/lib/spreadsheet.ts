// Reads a company's own spreadsheet of past jobs, whatever its columns are called.
import { parseLength, parseNumber, parseWeight, plain } from "./measure.ts";
import { pastJobSchema, type PastJob } from "./types.ts";

export type Cell = string | number | boolean | Date | null | undefined;

export const COLUMNS = [
  { key: "km", label: "Distance", needed: true, names: /\b(km|kms|kilometers|kilometres|distance|miles|mi)\b/ },
  { key: "widthM", label: "Width", needed: true, names: /\b(width|wide|w)\b/ },
  { key: "weightKg", label: "Weight", needed: true, names: /\b(weight|wt|kg|kgs|lb|lbs|tonnes|tons)\b/ },
  { key: "priceCents", label: "Price charged", needed: true, names: /\b(price|quote|quoted|amount|total|charged|revenue|rate|invoice)\b/ },
  { key: "lengthM", label: "Length", needed: false, names: /\b(length|long|l)\b/ },
  { key: "heightM", label: "Height", needed: false, names: /\b(height|high|tall|h)\b/ },
  { key: "date", label: "Date", needed: false, names: /\b(date|day|shipped|moved)\b/ },
  { key: "customer", label: "Customer", needed: false, names: /\b(customer|client|company|account)\b/ },
  { key: "pickup", label: "Pickup", needed: false, names: /\b(pickup|pick up|origin|from|shipper)\b/ },
  { key: "delivery", label: "Delivery", needed: false, names: /\b(delivery|deliver|destination|dest|to|consignee)\b/ },
  { key: "outcome", label: "Won or lost", needed: false, names: /\b(outcome|won|status|result)\b/ },
] as const;

export type ColumnKey = (typeof COLUMNS)[number]["key"];
export type Mapping = Partial<Record<ColumnKey, number>>;

const clean = (header: Cell) => plain(String(header ?? "")).toLowerCase().replace(/[_\-./()[\]]+/g, " ").replace(/\s+/g, " ").trim();

/** Guesses which column is which from the headings. A person can correct it before importing. */
export function guessColumns(headers: Cell[]): Mapping {
  const mapping: Mapping = {};
  const taken = new Set<number>();
  for (const { key, names } of COLUMNS) {
    const index = headers.findIndex((h, i) => !taken.has(i) && names.test(clean(h)));
    if (index >= 0) {
      mapping[key] = index;
      taken.add(index);
    }
  }
  return mapping;
}

/** Many sheets start with a title or an empty line. The heading row is the one with the most column names we know. */
export function findHeadingRow(table: Cell[][]): number {
  const scores = table.slice(0, 15).map((row) => Object.keys(guessColumns(row)).length);
  const best = Math.max(0, ...scores);
  return best < 2 ? 0 : scores.indexOf(best);
}

const LENGTHS = { m: 1, ft: 0.3048, in: 0.0254, cm: 0.01, mm: 0.001 };

/** The units a column can be in, and how many km, metres or kilograms one of each is. The first one is used when nobody says. */
export const UNITS: Partial<Record<ColumnKey, Record<string, number>>> = {
  km: { km: 1, miles: 1.609344 },
  widthM: LENGTHS, lengthM: LENGTHS, heightM: LENGTHS,
  weightKg: { kg: 1, lb: 0.45359237, tonnes: 1000, "US tons": 907.18474 },
};
export type Units = Partial<Record<ColumnKey, string>>;

const UNIT_NAMES: [string, RegExp][] = [
  ["km", /\b(km|kms|kilomet(er|re)s?)\b/], ["miles", /\b(miles?|mi)\b/],
  ["kg", /\b(kgs?|kilos?|kilograms?)\b/], ["lb", /\b(lbs?|pounds?)\b/], ["tonnes", /\b(tonnes?|t|mt|metric tons?)\b/], ["US tons", /\b(tons?)\b/],
  ["mm", /\bmm\b/], ["cm", /\bcm\b/], ["ft", /\b(ft|feet|foot)\b/], ["in", /\b(in|inch|inches)\b/], ["m", /\b(m|met(er|re)s?)\b/],
];

/** Guesses the unit from a heading such as "Width (ft)". `sure` is false when the heading does not say, so a person can check. */
export function guessUnit(key: ColumnKey, header: Cell): { unit: string; sure: boolean } | null {
  const options = UNITS[key];
  if (!options) return null;
  const text = clean(header);
  const named = UNIT_NAMES.find(([unit, pattern]) => unit in options && pattern.test(text));
  if (named) return { unit: named[0], sure: true };
  if ("ft" in options && plain(String(header ?? "")).includes("'")) return { unit: "ft", sure: true };
  return { unit: Object.keys(options)[0]!, sure: false };
}

/** Reads "$4,125.50" and "4 125,50 $". Anything unclear is null, so the row is listed as a problem. */
function toNumber(cell: Cell): number | null {
  if (typeof cell === "number") return Number.isFinite(cell) ? cell : null;
  return typeof cell === "string" ? parseNumber(cell.replace(/\$|\b(cad|cdn)\b/gi, "")) : null;
}

/** Text in a cell can have its own unit, such as 12'6" or 30,000 lbs. That unit beats the one in the heading. */
function toMeasure(key: ColumnKey, cell: Cell, unit: string): number | null {
  if (typeof cell !== "string") {
    const value = toNumber(cell);
    return value === null ? null : value * (UNITS[key]?.[unit] ?? 1);
  }
  if (key === "km") {
    const parts = plain(cell).trim().toLowerCase().match(/^([\d.,\s]+?)\s*(kms?|kilomet(?:er|re)s?|mi|miles?)?\.?$/);
    const value = parts ? parseNumber(parts[1]!) : null;
    const own = parts?.[2] ? (parts[2].startsWith("k") ? "km" : "miles") : unit;
    return value === null ? null : value * (UNITS.km![own] ?? 1);
  }
  const parsed = key === "weightKg" ? parseWeight(cell, unit) : parseLength(cell, unit);
  // "40 tons" has two meanings. The unit a person picked for the column decides.
  if (parsed.ok && parsed.warning && unit === "US tons") return parsed.value * 0.90718474;
  return parsed.ok ? parsed.value : null;
}

const toText = (cell: Cell) => (cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell ?? "").trim());

export interface ImportResult {
  jobs: PastJob[];
  problems: { row: number; text: string }[];
}

/** Rows with a problem are listed and left out. They are never guessed or quietly dropped. */
export function toPastJobs(table: Cell[][], mapping: Mapping, headingRow = 0, units: Units = {}): ImportResult {
  const headers = table[headingRow] ?? [];
  const jobs: PastJob[] = [];
  const problems: ImportResult["problems"] = [];
  const cell = (row: Cell[], key: ColumnKey) => (mapping[key] === undefined ? null : row[mapping[key]]);
  const measure = (row: Cell[], key: ColumnKey) => {
    const at = mapping[key];
    return at === undefined ? null : toMeasure(key, row[at], units[key] ?? guessUnit(key, headers[at])!.unit);
  };
  table.slice(headingRow + 1).forEach((row, i) => {
    if (row.every((c) => toText(c) === "")) return;
    /** The row number a person sees in Excel. */
    const rowNumber = headingRow + i + 2;
    const price = toNumber(cell(row, "priceCents"));
    const candidate = {
      id: `import-${rowNumber}-${toText(cell(row, "date"))}-${toText(cell(row, "customer"))}`,
      date: toText(cell(row, "date")),
      customer: toText(cell(row, "customer")),
      pickup: toText(cell(row, "pickup")),
      delivery: toText(cell(row, "delivery")),
      km: measure(row, "km"),
      lengthM: measure(row, "lengthM"),
      widthM: measure(row, "widthM"),
      heightM: measure(row, "heightM"),
      weightKg: measure(row, "weightKg"),
      priceCents: price === null ? null : Math.round(price * 100),
      outcome: /\b(lost|no|declined|rejected)\b/i.test(toText(cell(row, "outcome"))) ? "lost" : "done",
    };
    const checked = pastJobSchema.safeParse(candidate);
    if (checked.success) jobs.push(checked.data);
    else {
      const bad = [...new Set(checked.error.issues.map((issue) => COLUMNS.find((c) => c.key === issue.path[0])?.label ?? String(issue.path[0])))];
      problems.push({ row: rowNumber, text: `${bad.join(", ")} missing or not a number above zero` });
    }
  });
  return { jobs, problems };
}
