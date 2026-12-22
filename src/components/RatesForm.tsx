"use client";
// The company's own numbers. Nothing changes in any quote until "Save" is pressed.
import { useId, useState } from "react";
import { useApp } from "./AppProvider.tsx";
import { Button, Heading, Icon, NumberBox } from "./ui.tsx";
import { EXAMPLE_SETTINGS } from "../data/exampleSettings.ts";
import { sampleQuotes } from "../lib/store/appData.ts";
import { settingsSchema, type Settings, type Trailer } from "../lib/types.ts";

type Draft = { [K in keyof Settings]: Settings[K] };

export function RatesForm() {
  const { data, change, toast } = useApp();
  const [draft, setDraft] = useState<Draft>(data.settings);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const changed = JSON.stringify(draft) !== JSON.stringify(data.settings);
  const set = (part: Partial<Settings>) => setDraft((d) => ({ ...d, ...part }));
  const rate = (key: keyof Settings["rates"], value: number | null) => set({ rates: { ...draft.rates, [key]: value ?? 0 } });
  const trailer = (at: number, part: Partial<Trailer>) => set({ trailers: draft.trailers.map((t, i) => (i === at ? { ...t, ...part } : t)) });

  const save = () => {
    const checked = settingsSchema.safeParse({ ...draft, usingExampleRates: false });
    if (!checked.success) {
      const where = checked.error.issues[0]!.path;
      return setError(where[0] === "trailers" ? `Fill in every box for trailer ${Number(where[1]) + 1}. Sizes and weights must be more than zero.` : "Some boxes are empty or zero. Speeds, days and trailer sizes must be more than zero.");
    }
    setError(null);
    change((d) => ({ ...d, settings: checked.data }));
    setDraft(checked.data);
    toast("Rates saved. Every open quote now uses them.");
  };

  const box = (label: string, help: string, input: React.ReactNode) => (
    <div className="grid items-center gap-x-6 gap-y-1 border-t border-line py-2.5 sm:grid-cols-[minmax(0,1fr)_13rem]">
      <div><span className="block">{label}</span><span className="block text-sm text-muted">{help}</span></div>
      {input}
    </div>
  );

  return (
    <form className="space-y-12 px-4 py-8 pb-32 lg:px-8" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div>
        <Heading level={1}>Rates</Heading>
        <p className="mt-4 max-w-prose text-muted">{data.settings.usingExampleRates ? "These rates are made up, except diesel, which is Ontario's average pump price for the week of December 14, 2026. Put in your own numbers and save." : "Your own rates. Every quote uses them."}</p>
      </div>

      <div className="grid items-start gap-12 xl:grid-cols-2">
        <section aria-labelledby={`${id}costs`}>
          <Heading id={`${id}costs`}>What a job costs you</Heading>
          <div className="mt-5 border-b border-line">
            {box("Truck and driver", "Per hour of driving, with wages, truck payments, insurance and upkeep", <NumberBox label="Truck and driver per hour" prefix="$" suffix="/h" decimals={2} value={draft.rates.truckAndDriverPerHourCents / 100} onChange={(v) => rate("truckAndDriverPerHourCents", v === null ? null : Math.round(v * 100))} />)}
            {box("Diesel", "Per litre", <NumberBox label="Diesel per litre" prefix="$" suffix="/L" decimals={3} value={draft.rates.dieselPerLitreCents / 100} onChange={(v) => rate("dieselPerLitreCents", v === null ? null : Math.round(v * 100_000) / 1000)} />)}
            {box("Fuel use", "Litres for every 100 km, on average", <NumberBox label="Litres per 100 km" suffix="L" decimals={1} value={draft.rates.litresPer100Km} onChange={(v) => rate("litresPer100Km", v)} />)}
            {box("Escort vehicle", "Per km, for each escort", <NumberBox label="Escort per km" prefix="$" suffix="/km" decimals={2} value={draft.rates.escortPerKmCents / 100} onChange={(v) => rate("escortPerKmCents", v === null ? null : Math.round(v * 100))} />)}
            {box("Waiting", "Per hour at pickup and delivery", <NumberBox label="Waiting per hour" prefix="$" suffix="/h" decimals={2} value={draft.rates.waitingPerHourCents / 100} onChange={(v) => rate("waitingPerHourCents", v === null ? null : Math.round(v * 100))} />)}
          </div>
        </section>
        <section aria-labelledby={`${id}usual`}>
          <Heading id={`${id}usual`}>What is usual for you</Heading>
          <div className="mt-5 border-b border-line">
            {box("Profit", "Share of the final price", <NumberBox label="Profit" suffix="%" decimals={1} max={95} value={Math.round(draft.margin * 1000) / 10} onChange={(v) => set({ margin: (v ?? 0) / 100 })} />)}
            {box("Speed with a load", "Average over the whole trip", <NumberBox label="Speed with a load" suffix="km/h" max={110} value={draft.loadedSpeedKmh} onChange={(v) => set({ loadedSpeedKmh: v ?? 0 })} />)}
            {box("Speed when empty", "Average over the whole trip", <NumberBox label="Speed when empty" suffix="km/h" max={110} value={draft.emptySpeedKmh} onChange={(v) => set({ emptySpeedKmh: v ?? 0 })} />)}
            {box("Waiting time", "Hours at pickup and delivery together", <NumberBox label="Waiting time" suffix="h" decimals={1} value={draft.waitingHours} onChange={(v) => set({ waitingHours: v ?? 0 })} />)}
            {box("Price is good for", "Days, written in the reply", <NumberBox label="Price is good for" suffix="days" max={365} value={draft.quoteValidDays} onChange={(v) => set({ quoteValidDays: Math.round(v ?? 0) })} />)}
            {box("Follow up after", "Working days with no answer", <NumberBox label="Follow up after" suffix="days" max={60} value={draft.followUpDays} onChange={(v) => set({ followUpDays: Math.round(v ?? 0) })} />)}
          </div>
        </section>
      </div>

      <section aria-labelledby={`${id}name`}>
        <Heading id={`${id}name`}>How replies are signed</Heading>
        <div className="mt-5 grid max-w-2xl gap-5 sm:grid-cols-2">
          <div><label htmlFor={`${id}person`} className="mb-1 block text-muted">Your name</label><input id={`${id}person`} className="field" value={draft.senderName} onChange={(e) => set({ senderName: e.target.value })} /></div>
          <div><label htmlFor={`${id}company`} className="mb-1 block text-muted">Company</label><input id={`${id}company`} className="field" value={draft.companyName} onChange={(e) => set({ companyName: e.target.value })} /></div>
        </div>
      </section>

      <section aria-labelledby={`${id}trailers`}>
        <Heading id={`${id}trailers`}>Your trailers</Heading>
        <p className="mt-4 max-w-prose text-muted">List them from lightest to heaviest. The app suggests the first one that fits the load.</p>
        <ul className="mt-5 grid gap-x-8 gap-y-6 xl:grid-cols-2">
          {draft.trailers.map((t, i) => (
            <li key={t.id} className="border-t border-line pt-4">
              <div className="flex items-end gap-2">
                <div className="flex-1"><label htmlFor={`${id}t${i}`} className="mb-1 block text-muted">Trailer {i + 1}</label><input id={`${id}t${i}`} className="field font-bold" value={t.name} onChange={(e) => trailer(i, { name: e.target.value })} /></div>
                <button type="button" className="p-2.5 text-muted hover:text-strong disabled:text-line" disabled={i === 0} onClick={() => set({ trailers: draft.trailers.map((x, k) => (k === i - 1 ? t : k === i ? draft.trailers[i - 1]! : x)) })}><Icon name="back" className="rotate-90" /><span className="sr-only">Move {t.name} up</span></button>
                <button type="button" className="p-2.5 text-muted hover:text-bad disabled:text-line" disabled={draft.trailers.length === 1} onClick={() => set({ trailers: draft.trailers.filter((_, k) => k !== i) })}><Icon name="trash" /><span className="sr-only">Remove {t.name}</span></button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                {([["Carries up to", "maxCargoKg", "kg", 0], ["Empty, with truck", "emptyWeightKg", "kg", 0], ["Deck height", "deckHeightM", "m", 2], ["Deck length", "deckLengthM", "m", 1], ["Total length", "totalLengthM", "m", 1], ["Behind the deck", "behindDeckM", "m", 1], ["Last axle to end", "lastAxleToEndM", "m", 1]] as const).map(([label, key, unit, decimals]) => (
                  <NumberBox key={key} label={label} hideLabel={false} suffix={unit} decimals={decimals} value={t[key]} onChange={(v) => trailer(i, { [key]: v ?? 0 })} />
                ))}
                <label className="flex items-center gap-2 self-end pb-2"><input type="checkbox" className="size-4 accent-accent" checked={t.isFlatbed} onChange={(e) => trailer(i, { isFlatbed: e.target.checked })} />Flatbed</label>
              </div>
            </li>
          ))}
        </ul>
        <Button icon="plus" className="mt-6" onClick={() => set({ trailers: [...draft.trailers, { ...EXAMPLE_SETTINGS.trailers[3]!, id: crypto.randomUUID(), name: "New trailer" }] })}>Add a trailer</Button>
      </section>

      <section aria-labelledby={`${id}start`}>
        <Heading id={`${id}start`}>Start over</Heading>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button onClick={() => { change((d) => ({ ...d, settings: EXAMPLE_SETTINGS })); setDraft(EXAMPLE_SETTINGS); const before = data.settings; toast("Example rates are back.", () => { change((d) => ({ ...d, settings: before })); setDraft(before); }); }}>Go back to the example rates</Button>
          <Button onClick={() => { const before = data.quotes; change((d) => ({ ...d, quotes: d.quotes.filter((q) => !q.id.startsWith("sample-")) })); toast("Sample emails removed.", () => change((d) => ({ ...d, quotes: before }))); }}>Remove the sample emails</Button>
          <Button onClick={() => { const before = data.quotes; change((d) => ({ ...d, quotes: [...d.quotes.filter((q) => !q.id.startsWith("sample-")), ...sampleQuotes()] })); toast("Fresh sample emails added.", () => change((d) => ({ ...d, quotes: before }))); }}>Reset the sample emails</Button>
        </div>
      </section>

      {(changed || error) && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex flex-wrap items-center gap-4 border-t border-accent bg-page px-4 py-3 lg:px-8">
          <Button look="main" type="submit">Save rates</Button>
          <Button look="quiet" onClick={() => { setDraft(data.settings); setError(null); }}>Undo changes</Button>
          <p role="alert" className="text-bad">{error}</p>
        </div>
      )}
    </form>
  );
}
