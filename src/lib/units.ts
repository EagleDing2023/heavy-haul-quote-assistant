// Turns the units customers write (feet, inches, pounds, tons) into metres and kilograms.

const METRES_PER_INCH = 0.0254;
const KG_PER_POUND = 0.45359237;

export function feetInchesToMetres(feet: number, inches = 0): number {
  return (feet * 12 + inches) * METRES_PER_INCH;
}

export type LengthUnit = "m" | "cm" | "mm" | "ft" | "in";

export function toMetres(value: number, unit: LengthUnit): number {
  switch (unit) {
    case "m":
      return value;
    case "cm":
      return value / 100;
    case "mm":
      return value / 1000;
    case "ft":
      return feetInchesToMetres(value);
    case "in":
      return feetInchesToMetres(0, value);
  }
}

export type WeightUnit = "kg" | "lb" | "tonne" | "short ton" | "ton";

export interface WeightResult {
  kg: number;
  /** Set when the unit has two meanings, so a person should confirm it. */
  warning: string | null;
}

export function toKilograms(value: number, unit: WeightUnit): WeightResult {
  switch (unit) {
    case "kg":
      return { kg: value, warning: null };
    case "lb":
      return { kg: value * KG_PER_POUND, warning: null };
    case "tonne":
      return { kg: value * 1000, warning: null };
    case "short ton":
      return { kg: value * 2000 * KG_PER_POUND, warning: null };
    case "ton": {
      // "Ton" can mean 907 kg (US) or 1,000 kg (metric). Use the heavier one so rules are not missed.
      const shortTonKg = Math.round(value * 2000 * KG_PER_POUND);
      return {
        kg: value * 1000,
        warning: `"Ton" is unclear: ${value} could be ${shortTonKg} kg (US) or ${value * 1000} kg (metric). Using the heavier one. Ask the customer.`,
      };
    }
  }
}
