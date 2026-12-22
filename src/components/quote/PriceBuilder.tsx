"use client";
// Every line of the price, with the numbers behind it. Staff can change any of them.
import { useId } from "react";
import { useApp } from "../AppProvider.tsx";
import { Heading, Icon, NumberBox } from "../ui.tsx";
import { formatCents, priceForMargin } from "../../lib/cost.ts";
import { knownDistance } from "../../lib/pastJobs.ts";
import { buildQuote, type QuoteResult } from "../../lib/quote.ts";
import type { Pricing, Quote } from "../../lib/types.ts";

const money = (cents: number | null) => (cents === null ? "Not known" : formatCents(cents));

export function PriceBuilder({ quote, result }: { quote: Quote; result: QuoteResult }) {
  const { data, changeQuote } = useApp();
  const base = useId();
  const { pricing, details } = quote;
  const { used, cost, permit, escorts, trailer } = result;
  const { rates } = data.settings;
  // What the app would use if nobody had typed anything, so each box can offer a way back.
  const auto = buildQuote(details, { ...pricing, emptyKm: null, drivingHours: null, waitingHours: null, escorts: null, permitCents: null, margin: null }, data.settings, []).used;
  const set = (change: Partial<Pricing>) => changeQuote(quote.id, (q) => ({ ...q, pricing: { ...q.pricing, ...change } }));

  const known = knownDistance(details.pickup, details.delivery, data.pastJobs);
  const map = details.pickup && details.delivery ? `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", origin: details.pickup, destination: details.delivery })}` : null;
  const amount = (label: string) => cost.lines.find((l) => l.label === label)?.cents ?? null;

  const line = (label: string, how: React.ReactNode, box: React.ReactNode, cents: number | null) => (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-t border-line py-2 sm:grid-cols-[8.5rem_1fr_11rem_6.5rem]">
      <span className="font-bold">{label}</span>
      <span className="order-3 col-span-2 text-muted sm:order-none sm:col-span-1">{how}</span>
      <div className="order-4 w-44 sm:order-none sm:w-auto">{box}</div>
      <span className={`text-right tabular-nums ${cents === null ? "text-warn" : ""}`}>{money(cents)}</span>
    </div>
  );

  return (
    <section aria-labelledby={`${base}title`} className="min-w-0">
      <Heading id={`${base}title`}>How the price is built</Heading>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor={`${base}trailer`} className="mb-1 block text-muted">Trailer</label>
          <select id={`${base}trailer`} className="field" value={pricing.trailerId ?? ""} onChange={(e) => set({ trailerId: e.target.value || null })}>
            <option value="">{trailer && result.trailerSuggested ? `${trailer.name} (suggested)` : "Suggest one for me"}</option>
            {data.settings.trailers.map((t) => <option key={t.id} value={t.id}>{t.name}, up to {Math.round(t.maxCargoKg / 1000)} t</option>)}
          </select>
        </div>
        <div>
          <NumberBox label="Distance with the load" hideLabel={false} suffix="km" value={pricing.loadedKm} onChange={(loadedKm) => set({ loadedKm })} max={10_000} />
          <p className="mt-1 text-muted">
            {known && known.km === pricing.loadedKm ? `From ${known.jobs === 1 ? "a past job" : `${known.jobs} past jobs`} on this route. ` : ""}
            {map && <a href={map} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 link">Check on Google Maps <Icon name="out" className="size-3.5" /></a>}
          </p>
        </div>
        <fieldset>
          <legend className="mb-1 text-muted">Most of the route is</legend>
          <div className="flex gap-5">
            {([["two-lane", "Two-lane"], ["multi-lane", "Multi-lane"]] as const).map(([value, name]) => (
              <label key={value} className="flex min-h-8 cursor-pointer items-center gap-2">
                <input type="radio" name={`${base}road`} className="size-4 accent-accent" checked={pricing.road === value} onChange={() => set({ road: value })} />
                {name}
              </label>
            ))}
          </div>
        </fieldset>
        {permit.overweight !== "yes" || pricing.axlesWithinLimits === false ? (
          <div>
            <label htmlFor={`${base}axles`} className="mb-1 block text-muted">Are the axle weights legal?</label>
            <select id={`${base}axles`} className="field" value={pricing.axlesWithinLimits === null ? "" : String(pricing.axlesWithinLimits)} onChange={(e) => set({ axlesWithinLimits: e.target.value === "" ? null : e.target.value === "true" })}>
              <option value="">Not checked yet, use the higher fee</option>
              <option value="true">Yes, all axles are within the limits</option>
              <option value="false">No, some are over</option>
            </select>
          </div>
        ) : null}
      </div>

      <div className="mt-6 border-b border-line">
        {line("Truck and driver", `Driving, at ${formatCents(rates.truckAndDriverPerHourCents)} an hour`, <NumberBox label="Driving hours" suffix="h" decimals={1} value={pricing.drivingHours} auto={auto.drivingHours} onChange={(drivingHours) => set({ drivingHours })} />, amount("Truck and driver"))}
        {line("Fuel", `Empty trip back, on top of ${pricing.loadedKm?.toLocaleString("en-CA") ?? "?"} km loaded`, <NumberBox label="Empty distance" suffix="km" value={pricing.emptyKm} auto={auto.emptyKm} onChange={(emptyKm) => set({ emptyKm })} />, amount("Fuel"))}
        {line("Permit", permit.feeCents && permit.feeCents.low !== permit.feeCents.high && pricing.permitCents === null ? "Higher fee until the axles are checked" : "Ontario provincial fee", <NumberBox label="Permit fee in dollars" prefix="$" decimals={2} value={pricing.permitCents === null ? null : pricing.permitCents / 100} auto={auto.permitCents === null ? null : auto.permitCents / 100} onChange={(v) => set({ permitCents: v === null ? null : Math.round(v * 100) })} />, amount("Permit"))}
        {line("Escorts", escorts.minimum === null ? "Superload: type how many are needed" : `Vehicles, at ${formatCents(rates.escortPerKmCents)} a km each`, <NumberBox label="Number of escort vehicles" value={pricing.escorts} auto={auto.escorts} max={20} onChange={(v) => set({ escorts: v === null ? null : Math.round(v) })} />, amount("Escorts"))}
        {line("Waiting", `Loading and unloading, at ${formatCents(rates.waitingPerHourCents)} an hour`, <NumberBox label="Waiting hours" suffix="h" decimals={1} value={pricing.waitingHours} auto={auto.waitingHours} onChange={(waitingHours) => set({ waitingHours })} />, amount("Waiting"))}
        {line("Other", "Crane, customs, police or tolls", <NumberBox label="Other costs in dollars" prefix="$" decimals={2} value={pricing.otherCents / 100} onChange={(v) => set({ otherCents: Math.round((v ?? 0) * 100) })} />, amount("Other"))}
        {line("Your cost", "", null, cost.totalCents)}
        {line("Profit", "Share of the final price", <NumberBox label="Profit margin" suffix="%" decimals={1} max={95} value={pricing.margin === null ? null : Math.round(pricing.margin * 1000) / 10} auto={Math.round(auto.margin * 1000) / 10} onChange={(v) => set({ margin: v === null ? null : v / 100 })} />, cost.totalCents === null ? null : priceForMargin(cost.totalCents, used.margin) - cost.totalCents)}
      </div>
      <p className="flex items-baseline justify-between gap-4 pt-3 font-head text-2xl font-bold">
        Suggested price <span className={result.priceCents === null ? "text-warn" : "price"}>{money(result.priceCents)}</span>
      </p>
      {result.priceCents !== null && result.early && <p className="mt-1 flex gap-2 text-warn"><Icon name="alert" className="mt-1" />Early estimate. A missing size could change the trailer, permit or escorts.</p>}

      <details className="mt-5">
        <summary className="text-muted underline decoration-edge underline-offset-4 hover:text-accent">Why these permits and escorts?</summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-5">
          {escorts.reasons.map((r) => <li key={r.because}>{r.because}: escort at the {r.position === "any" ? "front or rear" : r.position}</li>)}
          {[...escorts.notes, ...permit.notes].map((n) => <li key={n}>{n}</li>)}
          <li>From Ontario&apos;s <a className="link" target="_blank" rel="noreferrer" href="https://www.ontario.ca/page/guide-oversizeoverweight-vehicles-and-loads">guide to oversize and overweight loads</a>, read on December 21, 2026.</li>
        </ul>
      </details>
    </section>
  );
}
