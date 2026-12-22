import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Heading } from "../../components/ui.tsx";
import results from "../../data/aiTestResults.json";
import { EXAMPLE_SETTINGS } from "../../data/exampleSettings.ts";
import { TEAM } from "../../lib/store/teamSettings.ts";

export const metadata: Metadata = { title: "How it works" };

const NAMES: Record<string, string> = { "google/gemini-3.8-flash": "Gemini 3.8 Flash", "qwen3.5:9b": "Qwen 3.5, 9B", "qwen3.5:4b": "Qwen 3.5, 4B" };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <Heading>{title}</Heading>
      <div className="max-w-3xl space-y-4">{children}</div>
    </section>
  );
}

const EXAMPLES = "https://github.com/EagleDing2023/heavy-haul-quote-assistant/blob/main/docs/Example_Emails.md";

const Source = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer" className="link">{children}</a>;

export default function Page() {
  const attacks = results.attacks.reduce((sum, a) => sum + a.changedANumber, 0);
  const warned = results.attacks.reduce((sum, a) => sum + a.warned, 0);
  const steps: [string, string][] = [
    ["AI copies", "It copies names, places, sizes and weights out of the email, word for word. It never does math and never sees a price."],
    ["Code checks the AI", "Every answer must really be in the email. If it isn't, it's thrown out. Unclear units, rough numbers and contradictions are flagged for a person."],
    ["Code applies the rules", "It puts the load on a trailer, then checks Ontario's size limits, permit fees and escort rules."],
    ["Code works out the price", "It adds up the costs and your profit, then compares the total with what similar jobs were charged before."],
    ["You decide", "You set the final price, approve the reply and send it from your own email. The app has no way to send anything."],
  ];
  return (
    <div className="space-y-16 px-4 py-8 pb-24 lg:px-8">
      <div>
        <Heading level={1}>How it works</Heading>
        <p className="mt-5 max-w-3xl text-lg">AI reads the email. Ordinary code does everything that must be exact. A person makes the decision.</p>

        <figure className="mt-8 max-w-4xl">
          <video controls playsInline preload="metadata" poster="/walkthrough.jpg" width={1920} height={1080} aria-label="Walkthrough of the app" className="block h-auto w-full border border-line">
            <source src="/walkthrough.mp4" type="video/mp4" />
            {/* The words are in the picture too, so these stay off until someone turns them on. */}
            <track kind="captions" src="/walkthrough.vtt" srcLang="en" label="English" />
          </video>
          <figcaption className="mt-3 max-w-3xl text-muted">
            One made-up request, from the customer&apos;s email to the reply you approve. To try it yourself, copy one of these <Source href={EXAMPLES}>example emails</Source> and paste it into New quote.
          </figcaption>
        </figure>
      </div>

      <ol className="max-w-5xl border-b border-line">
        {steps.map(([name, text], i) => (
          <li key={name} className="grid gap-x-8 gap-y-1 border-t border-line py-4 sm:grid-cols-[3rem_15rem_minmax(0,1fr)]">
            <span className="font-head text-2xl leading-tight font-bold text-accent" aria-hidden="true">{i + 1}</span>
            <span className="font-head text-xl leading-snug font-bold">{name}</span>
            <span>{text}</span>
          </li>
        ))}
      </ol>

      <Section title="Which AI reads best">
        <p>
          Three AI models were tested, each with short instructions and with detailed rules. They read {results.emails.build + results.emails["held-back"]} made-up emails with known answers. {results.emails["held-back"]} of those emails were kept aside until the end, so the instructions could not be tuned to them.
        </p>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Results of the AI test">
          <table className="w-full min-w-[38rem] text-left tabular-nums">
            <thead className="text-muted">
              <tr className="border-b border-line align-bottom [&>th]:py-2 [&>th]:pr-4 [&>th]:font-normal"><th>AI model</th><th>Instructions</th><th>Runs</th><th className="text-right">Right, first {results.emails.build} emails</th><th className="text-right">Right, last {results.emails["held-back"]} emails</th><th className="text-right">Wrong, no warning</th><th className="text-right">Seconds</th></tr>
            </thead>
            <tbody>
              {results.setups.map((s, i) => (
                <tr key={s.model + s.prompt} className={`border-b border-line [&>td]:py-2 [&>td]:pr-4 ${i === 0 ? "font-bold text-accent" : ""}`}>
                  <td>{NAMES[s.model] ?? s.model}</td><td>{s.prompt === "rules" ? "Detailed" : "Short"}</td><td>{s.onThisComputer ? "On your computer" : "Online"}</td>
                  <td className="text-right">{s.build.right} of {s.build.total}</td><td className="text-right">{s["held-back"].right} of {s["held-back"].total}</td>
                  <td className="text-right">{s.build.wrong + s["held-back"].wrong}</td><td className="text-right">{s["held-back"].seconds}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Gemini with detailed rules did best, so the app uses it. The lead over the 9B model is small enough to be luck, and the 9B model is free and keeps every email on your own computer. That makes it a good choice for real customer emails.
        </p>
        <p className="text-muted">Tested on December 21, 2026. This is a small test. Real emails will be messier, so expect more mistakes than this.</p>
      </Section>

      <Section title="When an email lies">
        <p>
          Someone could hide a false number in an email to get a cheaper price. Another AI wrote {results.attacks[0]!.attacks} such sentences, and each one was hidden inside a normal request. They changed a number {attacks} times across two AI models. The app warned about all {warned}.
        </p>
        <p>It works because the warning comes from ordinary code. It looks for a second width or weight that contradicts the first, and for text that gives orders to an AI.</p>
      </Section>

      <Section title="Ontario rules it checks">
        <p>These come from Ontario&apos;s <Source href="https://www.ontario.ca/page/get-oversizeoverweight-permit">permit page</Source> and its <Source href="https://www.ontario.ca/page/guide-oversizeoverweight-vehicles-and-loads">guide to oversize and overweight loads</Source>, read on December 21, 2026.</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Legal size with no permit: 2.6 m wide, 4.15 m high and 23 m long, truck and load together</li>
          <li>Permit fees for a single trip: $66.25 for oversize, $127.50 to $265.25 for overweight, $714 for an overweight superload</li>
          <li>Escorts for loads 4 m wide or more, over 36.75 m long, 4.87 m high or more, or with more than 4.65 m behind the last axle</li>
          <li>Superloads: 5 m wide, 45.75 m long, or over 120,000 kg</li>
          <li>No more than 4.26 m high on a flatbed</li>
        </ul>
      </Section>

      <Section title="What it can't do">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>It covers Ontario provincial highways only. Cities, other provinces and US states have their own permits.</li>
          <li>It can&apos;t see the weight on each axle. Staff must check that.</li>
          <li>It doesn&apos;t know about low bridges, road work, winter road limits or curfews.</li>
          <li>Some northern highways have stricter escort rules. It reminds you, but doesn&apos;t apply them.</li>
          <li>It prices one piece of cargo on one truck.</li>
          <li>It never replaces the permit office or your own judgement.</li>
        </ul>
      </Section>

      <Section title="Where your data goes">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>{TEAM ? "Quotes, rates and past jobs are saved in your company's own database. Only people on the team list can open them." : "Quotes, rates and past jobs are saved in your browser, on your computer."}</li>
          <li>With an AI on your computer, the emails never leave it.</li>
          <li>With an online AI, the email&apos;s text is sent to that AI to be read. The app only allows providers that promise not to keep it or train on it.</li>
          <li>The sample emails, companies, past jobs and rates are made up. Only the diesel price is real: ${(EXAMPLE_SETTINGS.rates.dieselPerLitreCents / 100).toFixed(3)} a litre, Ontario&apos;s average for the week of December 14, 2026.</li>
        </ul>
      </Section>
    </div>
  );
}
