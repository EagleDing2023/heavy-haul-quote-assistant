import { FLATBED_MAX_HEIGHT_M, LEGAL, type LoadedVehicle } from "./ontarioRules.ts";
import type { Cargo, Trailer } from "./types.ts";

/**
 * Works out the size and weight of truck, trailer and cargo together, which is what the rules look at.
 * ASSUMPTION: cargo starts at the front of the deck. Cargo longer than the deck reaches back over the wheels, then hangs off the end.
 */
export function loadOnTrailer(cargo: Cargo, trailer: Trailer | null): LoadedVehicle {
  if (trailer === null) return { widthM: atLeastLegal(cargo.widthM), heightM: null, lengthM: null, rearOverhangM: null, grossKg: null };
  const pastTheEnd = cargo.lengthM === null ? null : Math.max(0, cargo.lengthM - trailer.deckLengthM - trailer.behindDeckM);
  return {
    widthM: atLeastLegal(cargo.widthM),
    heightM: cargo.heightM === null ? null : tidy(cargo.heightM + trailer.deckHeightM),
    lengthM: pastTheEnd === null ? null : tidy(trailer.totalLengthM + pastTheEnd),
    // Ontario measures this from the centre of the last axle, not from the end of the trailer.
    rearOverhangM: pastTheEnd === null ? null : tidy(trailer.lastAxleToEndM + pastTheEnd),
    grossKg: cargo.weightKg === null ? null : tidy(cargo.weightKg + trailer.emptyWeightKg),
  };
}

/** A narrow load still rides on a 2.6 m wide trailer. */
function atLeastLegal(widthM: number | null): number | null {
  return widthM === null ? null : Math.max(LEGAL.widthM, tidy(widthM));
}

/** Removes tiny computer rounding errors, so 0.55 + 3.6 is 4.15 and not 4.1499999. */
function tidy(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/** Problems that mean this trailer is the wrong choice. */
export function trailerProblems(cargo: Cargo, trailer: Trailer): string[] {
  const problems: string[] = [];
  const loaded = loadOnTrailer(cargo, trailer);
  if (cargo.weightKg !== null && cargo.weightKg > trailer.maxCargoKg) {
    problems.push(`${trailer.name} carries up to ${trailer.maxCargoKg.toLocaleString("en-CA")} kg. This cargo is heavier.`);
  }
  if (trailer.isFlatbed && loaded.heightM !== null && loaded.heightM > FLATBED_MAX_HEIGHT_M) {
    problems.push(`Ontario allows at most ${FLATBED_MAX_HEIGHT_M} m on a flatbed. This would be ${loaded.heightM.toFixed(2)} m. Use a lower trailer.`);
  }
  return problems;
}

/** Things to look at that do not rule the trailer out. */
export function trailerNotes(cargo: Cargo, trailer: Trailer): string[] {
  if (cargo.lengthM === null || cargo.lengthM <= trailer.deckLengthM) return [];
  const longer = `The cargo is ${cargo.lengthM.toFixed(1)} m long and the ${trailer.name.toLowerCase()}'s deck is ${trailer.deckLengthM} m.`;
  return [trailer.behindDeckM > 0 ? `${longer} It would sit above the wheels, so the loaded height may be more than shown.` : `${longer} It hangs off the back.`];
}

/**
 * Suggests a trailer. Trailers are listed from lightest to heaviest duty, so the first one that works is the cheapest.
 * Staff can always pick a different one.
 */
export function suggestTrailer(cargo: Cargo, trailers: Trailer[]): Trailer | null {
  if (cargo.weightKg === null) return null;
  const possible = trailers.filter((t) => trailerProblems(cargo, t).length === 0);
  const fits = possible.find((t) => {
    const loaded = loadOnTrailer(cargo, t);
    const lowEnough = loaded.heightM === null || loaded.heightM <= LEGAL.heightM;
    const longEnough = cargo.lengthM === null || cargo.lengthM <= t.deckLengthM;
    return lowEnough && longEnough;
  });
  if (fits) return fits;
  // Nothing fits perfectly: take the lowest deck that can carry it.
  return possible.reduce<Trailer | null>((best, t) => (best === null || t.deckHeightM < best.deckHeightM ? t : best), null);
}
