// The statistics behind "what did jobs like this cost before?".
// It fits a line of best fit through past jobs, then works out a range for ONE new job (a prediction interval).

/** Turns a square matrix into its inverse. Returns null when that is impossible. */
export function invert(matrix: number[][]): number[][] | null {
  const n = matrix.length;
  const work = matrix.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let best = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(work[r]![col]!) > Math.abs(work[best]![col]!)) best = r;
    const pivot = work[best]![col]!;
    if (!(Math.abs(pivot) > 1e-10)) return null;
    [work[col], work[best]] = [work[best]!, work[col]!];
    const pivotRow = work[col]!.map((x) => x / pivot);
    work[col] = pivotRow;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = work[r]![col]!;
      work[r] = work[r]!.map((x, j) => x - factor * pivotRow[j]!);
    }
  }
  return work.map((row) => row.slice(n));
}

const dot = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * b[i]!, 0);

export interface Fit {
  coefficients: number[];
  inverse: number[][];
  /** Actual minus predicted, for each past job. */
  residuals: number[];
  /** How unusual each past job is compared with the others. */
  leverages: number[];
  degreesOfFreedom: number;
  variance: number;
}

/** Least squares. Each row starts with 1, followed by that job's numbers. */
export function fitLine(rows: number[][], y: number[]): Fit | null {
  const n = rows.length;
  const p = rows[0]?.length ?? 0;
  if (n <= p + 1 || p === 0) return null;
  const xtx = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => rows.reduce((s, r) => s + r[i]! * r[j]!, 0)));
  const inverse = invert(xtx);
  if (inverse === null) return null;
  const xty = Array.from({ length: p }, (_, i) => rows.reduce((s, r, k) => s + r[i]! * y[k]!, 0));
  const coefficients = inverse.map((row) => dot(row, xty));
  const residuals = rows.map((r, k) => y[k]! - dot(r, coefficients));
  const leverages = rows.map((r) => leverage(inverse, r));
  const degreesOfFreedom = n - p;
  return { coefficients, inverse, residuals, leverages, degreesOfFreedom, variance: dot(residuals, residuals) / degreesOfFreedom };
}

export function leverage(inverse: number[][], row: number[]): number {
  return dot(row, inverse.map((r) => dot(r, row)));
}

export interface Range {
  low: number;
  middle: number;
  high: number;
}

/** The range that should hold the NEXT job `coverage` of the time, e.g. 0.8 for 8 out of 10. */
export function predictNext(fit: Fit, row: number[], coverage: number): Range {
  const middle = dot(row, fit.coefficients);
  // The "1 +" is what makes this a range for one job, not for the average of many jobs.
  const spread = Math.sqrt(fit.variance * (1 + leverage(fit.inverse, row)));
  const half = studentT(0.5 + coverage / 2, fit.degreesOfFreedom) * spread;
  return { low: middle - half, middle, high: middle + half };
}

/**
 * Tests the method on the past jobs themselves: hide one job, predict it from the rest, compare.
 * Uses the standard shortcut, which gives the same answer as refitting once per job.
 */
export function hideOneCheck(fit: Fit, coverage: number): { error: number; inside: boolean }[] {
  const df = fit.degreesOfFreedom - 1;
  const limit = studentT(0.5 + coverage / 2, df);
  return fit.residuals.map((e, i) => {
    const room = 1 - fit.leverages[i]!;
    const varianceWithout = (fit.degreesOfFreedom * fit.variance - (e * e) / room) / df;
    return { error: e / room, inside: Math.abs(e) <= limit * Math.sqrt(varianceWithout * room) };
  });
}

/** The Student t value that a share `probability` of results falls below. */
export function studentT(probability: number, df: number): number {
  if (!(probability > 0 && probability < 1) || !(df > 0)) throw new RangeError("Need 0 < probability < 1 and df > 0");
  if (probability === 0.5) return 0;
  if (probability < 0.5) return -studentT(1 - probability, df);
  let low = 0;
  let high = 1;
  while (studentTBelow(high, df) < probability) high *= 2;
  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2;
    if (studentTBelow(mid, df) < probability) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

function studentTBelow(t: number, df: number): number {
  return 1 - 0.5 * incompleteBeta(df / (df + t * t), df / 2, 0.5);
}

function logGamma(z: number): number {
  // Lanczos approximation.
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.001208650973866179, -0.000005395239384953];
  const base = z + 5.5;
  const series = g.reduce((sum, c, i) => sum + c / (z + 1 + i), 1.000000000190015);
  return (z + 0.5) * Math.log(base) - base + Math.log((2.5066282746310005 * series) / z);
}

function incompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (front * betaFraction(x, a, b)) / a : 1 - (front * betaFraction(1 - x, b, a)) / b;
}

function betaFraction(x: number, a: number, b: number): number {
  const tiny = 1e-300;
  const safe = (v: number) => (Math.abs(v) < tiny ? tiny : v);
  let c = 1;
  let d = 1 / safe(1 - ((a + b) * x) / (a + 1));
  let result = d;
  for (let m = 1; m <= 300; m++) {
    const even = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    d = 1 / safe(1 + even * d);
    c = safe(1 + even / c);
    result *= d * c;
    const odd = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 / safe(1 + odd * d);
    c = safe(1 + odd / c);
    const step = d * c;
    result *= step;
    if (Math.abs(step - 1) < 1e-14) break;
  }
  return result;
}
