// Reads sizes and weights the way people write them: 15'6", 4,72 m, 132,000 lbs, 60 tonnes.
import { feetInchesToMetres, toKilograms, toMetres, type LengthUnit, type WeightUnit } from "./units.ts";

export type Parsed = { ok: true; value: number; warning: string | null } | { ok: false; reason: string };

const NUMBER = String.raw`\d[\d,.\s]*(?:\s+\d+\/\d+)?|\d+\/\d+`;

/** "4,72" is 4.72 but "4,720" is 4720, because a comma before exactly three digits separates thousands. */
export function parseNumber(text: string): number | null {
  const fraction = text.trim().match(/^(?:(\d+)[\s-]+)?(\d+)\/(\d+)$/);
  if (fraction) {
    const bottom = Number(fraction[3]);
    return bottom === 0 ? null : Number(fraction[1] ?? 0) + Number(fraction[2]) / bottom;
  }
  let s = text.trim().replace(/(\d)[\s\u00a0\u202f](?=\d{3}(?!\d))/g, "$1");
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replaceAll(",", "");
  else if (/^\d+,\d+$/.test(s)) s = s.replace(",", ".");
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

/** Makes curly quotes and odd spaces plain, so 15’6” and 15'6" are the same. */
export function plain(text: string): string {
  return text
    .replace(/[\u2018\u2019\u201b\u2032\u00b4`]/g, "'")
    .replace(/[\u201c\u201d\u201f\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u00a0\u2000-\u200a\u202f]/g, " ");
}

const LENGTH_UNITS: [RegExp, LengthUnit][] = [
  [/^(mm|millimet(?:er|re)s?|millimètres?)$/i, "mm"],
  [/^(cm|centimet(?:er|re)s?|centimètres?)$/i, "cm"],
  [/^(m|met(?:er|re)s?|mètres?|mtrs?)$/i, "m"],
  [/^(ft|foot|feet|'|pieds?|pi)$/i, "ft"],
  [/^(in|inch|inches|"|''|pouces?|po)$/i, "in"],
];

const WEIGHT_UNITS: [RegExp, WeightUnit, number][] = [
  [/^(kgs?|kilos?|kilograms?|kilogrammes?)$/i, "kg", 1],
  [/^(lbs?|pounds?|livres?|#)$/i, "lb", 1],
  [/^(kips?)$/i, "lb", 1000],
  [/^(tonnes?|metric tons?|mt|tonnes? métriques?)$/i, "tonne", 1],
  [/^(short tons?|us tons?)$/i, "short ton", 1],
  [/^(tons?|t)$/i, "ton", 1],
];

/** `unit` is used only when the text itself has no unit, e.g. "15.5" under a heading that says feet. */
export function parseLength(text: string, unit: string | null = null): Parsed {
  const s = plain(text).trim().toLowerCase();
  const feetInches = s.match(/^(\d+(?:\.\d+)?)\s*(?:'|ft\.?|feet|foot|pieds?)\s*-?\s*(\d+(?:\.\d+)?(?:[\s-]+\d+\/\d+)?|\d+\/\d+)\s*(?:"|''|in\.?|inch(?:es)?|pouces?)?$/);
  if (feetInches) {
    const inches = parseNumber(feetInches[2]!);
    if (inches === null || inches >= 12) return { ok: false, reason: `"${text}" is not a clear size` };
    return { ok: true, value: feetInchesToMetres(Number(feetInches[1]), inches), warning: null };
  }
  const dashed = /^ft and in$/.test(unit ?? "") ? s.match(/^(\d+)\s*[-\s]\s*(\d+)$/) : null;
  if (dashed && Number(dashed[2]) < 12) return { ok: true, value: feetInchesToMetres(Number(dashed[1]), Number(dashed[2])), warning: null };
  const parts = s.match(new RegExp(`^(${NUMBER})\\s*([a-zè'"]*)\\.?$`));
  const amount = parts ? parseNumber(parts[1]!) : null;
  if (!parts || amount === null) return { ok: false, reason: `"${text}" is not a clear size` };
  const written = parts[2] || plain(unit ?? "").trim().toLowerCase().replace(/\.$/, "");
  const match = LENGTH_UNITS.find(([pattern]) => pattern.test(written));
  if (!match) return { ok: false, reason: `"${text}" has no unit, such as m or ft` };
  if (!(amount > 0)) return { ok: false, reason: "Size must be more than zero" };
  return { ok: true, value: toMetres(amount, match[1]), warning: null };
}

export function parseWeight(text: string, unit: string | null = null): Parsed {
  const s = plain(text).trim().toLowerCase();
  const parts = s.match(new RegExp(`^(${NUMBER})\\s*(k(?![a-z]))?\\s*([a-zé# ]*)\\.?$`));
  const amount = parts ? parseNumber(parts[1]!) : null;
  if (!parts || amount === null) return { ok: false, reason: `"${text}" is not a clear weight` };
  const written = parts[3]?.trim() || plain(unit ?? "").trim().toLowerCase().replace(/\.$/, "");
  const match = WEIGHT_UNITS.find(([pattern]) => pattern.test(written));
  if (!match) return { ok: false, reason: `"${text}" has no unit, such as kg or lb` };
  if (!(amount > 0)) return { ok: false, reason: "Weight must be more than zero" };
  const { kg, warning } = toKilograms(amount * (parts[2] ? 1000 : 1) * match[2], match[1]);
  return { ok: true, value: kg, warning };
}

/** 4.7244 becomes: 4.72 m (15′ 6″) */
export function formatLength(metres: number): string {
  const totalInches = Math.round(metres / 0.0254);
  return `${metres.toFixed(2)} m (${Math.floor(totalInches / 12)}′ ${totalInches % 12}″)`;
}

/** 60000 becomes: 60,000 kg (132,277 lb) */
export function formatWeight(kg: number): string {
  const whole = (n: number) => Math.round(n).toLocaleString("en-CA");
  return `${whole(kg)} kg (${whole(kg / 0.45359237)} lb)`;
}
