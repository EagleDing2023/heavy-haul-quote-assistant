import type { Settings } from "../lib/types.ts";

/**
 * Made-up rates and typical trailer sizes, so the app works before anyone sets it up.
 * Only diesel is real: Ontario's average pump price for the week of December 14, 2026.
 */
export const EXAMPLE_SETTINGS: Settings = {
  companyName: "Your company",
  senderName: "Your name",
  quoteValidDays: 30,
  followUpDays: 3,
  rates: {
    truckAndDriverPerHourCents: 15_000,
    dieselPerLitreCents: 198.8,
    litresPer100Km: 60,
    escortPerKmCents: 200,
    waitingPerHourCents: 15_000,
  },
  loadedSpeedKmh: 60,
  emptySpeedKmh: 80,
  waitingHours: 3,
  margin: 0.2,
  usingExampleRates: true,
  // Lightest duty first: the app suggests the first one that fits.
  trailers: [
    { id: "flatbed", name: "Flatbed", deckHeightM: 1.5, deckLengthM: 14.6, emptyWeightKg: 15_000, totalLengthM: 22.5, behindDeckM: 0, lastAxleToEndM: 1, maxCargoKg: 25_000, isFlatbed: true },
    { id: "step-deck", name: "Step deck", deckHeightM: 1, deckLengthM: 11.5, emptyWeightKg: 16_000, totalLengthM: 23, behindDeckM: 0, lastAxleToEndM: 1, maxCargoKg: 24_000, isFlatbed: false },
    { id: "stretch", name: "Stretch flatbed", deckHeightM: 1.5, deckLengthM: 24, emptyWeightKg: 18_000, totalLengthM: 32, behindDeckM: 0, lastAxleToEndM: 1, maxCargoKg: 28_000, isFlatbed: true },
    { id: "lowboy", name: "Lowboy", deckHeightM: 0.55, deckLengthM: 8.8, emptyWeightKg: 21_000, totalLengthM: 24, behindDeckM: 4.2, lastAxleToEndM: 0.8, maxCargoKg: 40_000, isFlatbed: false },
    { id: "multi-axle", name: "Multi-axle lowboy", deckHeightM: 0.7, deckLengthM: 10, emptyWeightKg: 38_000, totalLengthM: 32, behindDeckM: 8.5, lastAxleToEndM: 0.8, maxCargoKg: 80_000, isFlatbed: false },
    { id: "platform", name: "Hydraulic platform", deckHeightM: 1.1, deckLengthM: 18, emptyWeightKg: 60_000, totalLengthM: 38, behindDeckM: 0, lastAxleToEndM: 1, maxCargoKg: 180_000, isFlatbed: false },
  ],
};
