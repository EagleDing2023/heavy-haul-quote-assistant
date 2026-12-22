// Ontario oversize/overweight rules for a single trip on provincial highways.
// Sources, read Dec 21, 2026:
//   PERMIT: https://www.ontario.ca/page/get-oversizeoverweight-permit
//   GUIDE:  https://www.ontario.ca/page/guide-oversizeoverweight-vehicles-and-loads
// All sizes are for the truck AND load together, not the cargo alone.

export interface LoadedVehicle {
  widthM: number | null;
  heightM: number | null;
  lengthM: number | null;
  rearOverhangM: number | null;
  grossKg: number | null;
}

export type RoadType = "multi-lane" | "two-lane";
export type YesNoUnknown = "yes" | "no" | "unknown";

/** GUIDE, "Weight & Dimension Limitations" (combination of vehicles). */
export const LEGAL = { widthM: 2.6, heightM: 4.15, lengthM: 23 } as const;

/** PERMIT, "Superloads". The guide requires superload escorts at 5 m and 45.75 m exactly, so we use "at or above". */
export const SUPERLOAD = { widthM: 5, lengthM: 45.75, grossKg: 120_000 } as const;

/**
 * ASSUMPTION: above this gross weight a load is always overweight. Below it, a load can still be
 * overweight on one group of axles, which this tool cannot see.
 */
export const GROSS_ALWAYS_OVERWEIGHT_KG = 63_500;

/** GUIDE, "Single Trip Permits": the tallest load allowed on a flatbed trailer. */
export const FLATBED_MAX_HEIGHT_M = 4.26;

/** PERMIT, "Fees". In cents. */
export const FEES = {
  oversizeOnly: 6_625,
  overweightTo100Km: 12_750,
  overweightTo500Km: 20_400,
  overweightOver500Km: 26_525,
  overweightSuperload: 71_400,
} as const;

function over(value: number | null, limit: number): YesNoUnknown {
  if (value === null) return "unknown";
  return value > limit ? "yes" : "no";
}

function atLeast(value: number | null, limit: number): YesNoUnknown {
  if (value === null) return "unknown";
  return value >= limit ? "yes" : "no";
}

/** One "yes" is enough. A "no" needs every answer to be "no". */
function anyOf(answers: YesNoUnknown[]): YesNoUnknown {
  if (answers.includes("yes")) return "yes";
  return answers.includes("unknown") ? "unknown" : "no";
}

export function isSuperload(v: LoadedVehicle): YesNoUnknown {
  return anyOf([
    atLeast(v.widthM, SUPERLOAD.widthM),
    atLeast(v.lengthM, SUPERLOAD.lengthM),
    over(v.grossKg, SUPERLOAD.grossKg),
  ]);
}

export interface PermitResult {
  oversize: YesNoUnknown;
  overweight: YesNoUnknown;
  superload: YesNoUnknown;
  /** Lowest and highest provincial fee that could apply. Null when we cannot tell yet. */
  feeCents: { low: number; high: number } | null;
  notes: string[];
}

function overweightFee(grossKg: number, provincialKm: number | null): number | null {
  if (grossKg > SUPERLOAD.grossKg) return FEES.overweightSuperload;
  if (provincialKm === null) return null;
  if (provincialKm <= 100) return FEES.overweightTo100Km;
  if (provincialKm <= 500) return FEES.overweightTo500Km;
  return FEES.overweightOver500Km;
}

/**
 * @param axlesWithinLimits Staff's answer to "are the axle weights legal?". Null means nobody has checked yet.
 */
export function checkPermit(
  v: LoadedVehicle,
  provincialKm: number | null,
  axlesWithinLimits: boolean | null = null,
): PermitResult {
  const notes: string[] = [];
  const oversize = anyOf([
    over(v.widthM, LEGAL.widthM),
    over(v.heightM, LEGAL.heightM),
    over(v.lengthM, LEGAL.lengthM),
  ]);
  const superload = isSuperload(v);

  let overweight: YesNoUnknown = "unknown";
  if (v.grossKg !== null && v.grossKg > GROSS_ALWAYS_OVERWEIGHT_KG) overweight = "yes";
  else if (axlesWithinLimits !== null && v.grossKg !== null) overweight = axlesWithinLimits ? "no" : "yes";
  else if (v.grossKg !== null) notes.push("Check the weight on each group of axles. It can be over the limit even when the total is not.");

  let feeCents: PermitResult["feeCents"] = null;
  if (v.grossKg !== null) {
    const heavyFee = overweightFee(v.grossKg, provincialKm);
    const lightFee = oversize === "unknown" ? null : oversize === "yes" ? FEES.oversizeOnly : 0;
    if (overweight === "yes") {
      if (heavyFee !== null) feeCents = { low: heavyFee, high: heavyFee };
    } else if (overweight === "no") {
      if (lightFee !== null) feeCents = { low: lightFee, high: lightFee };
    } else if (heavyFee !== null) {
      feeCents = { low: lightFee ?? 0, high: heavyFee };
    }
    if (heavyFee === null && overweight !== "no") notes.push("Enter the distance on provincial highways to get the permit fee.");
  } else {
    notes.push("Enter the total weight of truck, trailer and load to get the permit fee.");
  }

  if (superload === "yes") {
    notes.push("Superload: needs certified superload escorts and a traffic management plan. Approval can take up to 6 months.");
    if (v.grossKg !== null && v.grossKg > SUPERLOAD.grossKg) {
      notes.push("Over 120,000 kg: an engineer must also check the bridges on the route.");
    }
  }
  notes.push("Covers Ontario provincial highways only. Cities, other provinces and US states have their own permits.");
  if (oversize !== "no") notes.push("Some northern highways, such as 101 and 144, have stricter escort rules. Check the route.");
  return { oversize, overweight, superload, feeCents, notes };
}

type Position = "front" | "rear" | "any";

export interface EscortReason {
  because: string;
  position: Position;
}

export interface EscortResult {
  reasons: EscortReason[];
  /** Fewest escorts if one vehicle can cover several reasons. Null for superloads. */
  minimum: number | null;
  /** Escorts if every reason needs its own vehicle. Null for superloads. */
  ifSeparate: number | null;
  /** Measurements we still need before this answer is complete. */
  missing: string[];
  notes: string[];
}

/** GUIDE, "Escort Requirements". */
export function checkEscorts(v: LoadedVehicle, road: RoadType): EscortResult {
  const reasons: EscortReason[] = [];
  const notes: string[] = [];
  const missing: string[] = [];
  if (v.widthM === null) missing.push("width");
  if (v.heightM === null) missing.push("loaded height");
  if (v.lengthM === null) missing.push("total length");
  if (v.rearOverhangM === null) missing.push("rear overhang");
  if (v.grossKg === null) missing.push("total weight");

  if (isSuperload(v) === "yes") {
    notes.push("Superload: certified superload escorts are required. The guide does not give a number, so staff must decide.");
    return { reasons, minimum: null, ifSeparate: null, missing, notes };
  }

  if (v.widthM !== null && v.widthM > 3.99) {
    if (road === "multi-lane") {
      reasons.push({ because: "Width of 4 m or more", position: "rear" });
    } else {
      reasons.push({ because: "Width of 4 m or more", position: "front" });
      if (v.widthM > 4.59) reasons.push({ because: "Width of 4.6 m or more on a two-lane highway", position: "rear" });
    }
  }
  if (v.lengthM !== null && v.lengthM > 36.75) reasons.push({ because: "Length over 36.75 m", position: "any" });
  if (v.rearOverhangM !== null && v.rearOverhangM > 4.65) {
    reasons.push({ because: "Rear overhang over 4.65 m", position: "rear" });
  }
  if (v.heightM !== null && v.heightM > 4.86) {
    reasons.push({ because: "Height of 4.87 m or more (pole car)", position: "front" });
  }

  const positions = new Set(reasons.map((r) => r.position).filter((p) => p !== "any"));
  const minimum = reasons.length === 0 ? 0 : Math.max(1, positions.size);
  const ifSeparate = reasons.length;
  if (minimum !== ifSeparate) {
    notes.push(`Between ${minimum} and ${ifSeparate} escorts: the guide does not say if one vehicle can cover two reasons. Confirm with the permit office.`);
  }
  return { reasons, minimum, ifSeparate, missing, notes };
}
