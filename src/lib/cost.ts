// Adds up the cost of a job. All money is in whole cents so nothing is lost to rounding.
// Every rate is typed in by staff. This file contains no prices.

export interface Rates {
  truckAndDriverPerHourCents: number;
  dieselPerLitreCents: number;
  litresPer100Km: number;
  escortPerKmCents: number;
  waitingPerHourCents: number;
}

export interface JobInputs {
  loadedKm: number | null;
  emptyKm: number | null;
  drivingHours: number | null;
  waitingHours: number | null;
  escorts: number | null;
  permitCents: number | null;
  /** Anything else: loading crane, customs, police, tolls. */
  otherCents: number;
}

export interface CostLine {
  label: string;
  /** Null means we do not know yet. It is never treated as zero. */
  cents: number | null;
  how: string;
}

export interface CostResult {
  lines: CostLine[];
  /** Null until every line is known. */
  totalCents: number | null;
  missing: string[];
}

function line(label: string, how: string, values: (number | null)[], work: (v: number[]) => number): CostLine {
  const known = values.filter((v): v is number => v !== null);
  if (known.length !== values.length) return { label, cents: null, how: "Not known yet" };
  if (known.some((v) => !Number.isFinite(v) || v < 0)) throw new RangeError(`${label}: values must be zero or more`);
  return { label, cents: Math.round(work(known)), how };
}

const show = (n: number | null) => (n === null ? "?" : n.toLocaleString("en-CA", { maximumFractionDigits: 1 }));

export function addUpCost(job: JobInputs, rates: Rates): CostResult {
  const r = rates;
  const lines = [
    line("Truck and driver", `${show(job.drivingHours)} h driving`, [job.drivingHours, r.truckAndDriverPerHourCents], ([h, c]) => h! * c!),
    line(
      "Fuel",
      `${show(job.loadedKm)} km loaded + ${show(job.emptyKm)} km empty`,
      [job.loadedKm, job.emptyKm, r.litresPer100Km, r.dieselPerLitreCents],
      ([loaded, empty, litres, cents]) => (((loaded! + empty!) * litres!) / 100) * cents!,
    ),
    line("Permit", "Ontario provincial fee", [job.permitCents], ([c]) => c!),
    line("Escorts", `${show(job.escorts)} escort${job.escorts === 1 ? "" : "s"} for ${show(job.loadedKm)} km`, [job.escorts, job.loadedKm, r.escortPerKmCents], ([n, km, c]) => n! * km! * c!),
    line("Waiting", `${show(job.waitingHours)} h waiting`, [job.waitingHours, r.waitingPerHourCents], ([h, c]) => h! * c!),
    line("Other", "Typed in by staff", [job.otherCents], ([c]) => c!),
  ];
  const missing = lines.filter((l) => l.cents === null).map((l) => l.label);
  const totalCents = missing.length > 0 ? null : lines.reduce((sum, l) => sum + (l.cents ?? 0), 0);
  return { lines, totalCents, missing };
}

/**
 * Price that leaves the chosen profit margin. Margin is profit as a share of the PRICE, not the cost:
 * a $8,000 cost at 20% margin gives a $10,000 price.
 */
export function priceForMargin(totalCents: number, margin: number): number {
  if (!(margin >= 0 && margin < 1)) throw new RangeError("Margin must be from 0 up to, but not including, 1");
  return Math.round(totalCents / (1 - margin));
}

export function formatCents(cents: number): string {
  return new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(cents / 100);
}
