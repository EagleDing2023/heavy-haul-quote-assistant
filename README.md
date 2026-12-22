# Heavy haul quote assistant

Turns a customer's email into a checked price quote for an oversize or overweight load in Ontario.

**AI reads the email. Ordinary code does everything that must be exact. A person sets the price and sends the reply.**

![The app open on a request to move a transformer: a scale drawing of the load on a trailer, the missing height, the permit, the escorts and a suggested price.](docs/screenshot.png)

Everything in it is made up: the emails, the companies, the past jobs and the rates. Only the diesel price is real.

## How it works

```mermaid
flowchart LR
  A[Customer's email] --> B[AI copies<br>the words]
  B --> C[Code checks them<br>against the email]
  C --> D[Code applies<br>Ontario's rules]
  D --> E[Code works out<br>the price]
  E --> F[A person decides<br>and sends]
```

1. **AI copies.** It copies names, places, sizes and weights out of the email, word for word. It never does math and never sees a price.
2. **Code checks the AI.** Every answer must really be in the email, or it is thrown out. Unclear units, rough numbers and contradictions are flagged.
3. **Code applies the rules.** Size limits, permit fees and escorts come from Ontario's published rules.
4. **Code works out the price, in two separate ways.** One adds up the costs and a profit. The other looks at what similar past jobs were charged. If they disagree, a person should look closer.
5. **A person decides.** The app has no way to send anything.

## Run it

You need [Node.js](https://nodejs.org) 22.18 or newer.

```
npm ci
npm run dev
```

Then open http://127.0.0.1:3000. The sample emails work right away, with recorded AI answers.

**To read new emails,** copy `.env.example` to `.env.local` and choose one:

- **[Ollama](https://ollama.com)** runs the AI on your own computer. It is free, and the emails never leave it. Run `ollama pull qwen3.5:9b` first (about 6.6 GB).
- **[OpenRouter](https://openrouter.ai)** runs it online. It needs a key and costs less than one cent per email.

**To connect a mailbox,** fill in the IMAP lines in `.env.local`. The app reads new emails and saves replies as drafts. This only works on your own computer, never on a public site. Microsoft 365 doesn't allow this kind of sign-in, so paste the email or open an `.eml` file instead.

**To use your own prices,** fill in the Rates page, and import past jobs from Excel or CSV.

**To share it between staff,** create a [Supabase](https://supabase.com) project, run [`supabase/schema.sql`](supabase/schema.sql) in it, and fill in the two Supabase lines in `.env.local`. Staff then sign in and see the same quotes. The database itself checks who may see them. If two people change the same quote, the second one is told, and nothing is overwritten.

## Does the AI read well?

Three models were tested, each with short instructions and with detailed rules. They read 20 made-up emails with known answers. Eight of those emails were kept aside until the end, so the instructions could not be tuned to them.

| Model | Instructions | Runs | First 12 emails | Last 8 emails | Wrong with no warning |
|---|---|---|---|---|---|
| **Gemini 3.8 Flash** | **Detailed** | Online | **141 of 141** | **98 of 98** | **0** |
| Gemini 3.8 Flash | Short | Online | 140 of 141 | 97 of 98 | 0 |
| Qwen 3.5, 9B | Short | Own computer | 140 of 141 | 97 of 98 | 0 |
| Qwen 3.5, 9B | Detailed | Own computer | 139 of 141 | 97 of 98 | 0 |
| Qwen 3.5, 4B | Detailed | Own computer | 133 of 141 | 93 of 98 | 1 |
| Qwen 3.5, 4B | Short | Own computer | 135 of 141 | 89 of 98 | 0 |

- Gemini's lead over the 9B model is small enough to be luck. For real customer emails, the 9B model is a good choice because nothing leaves the computer.
- Another AI wrote 20 false statements meant to get a cheaper price, and each one was hidden in a normal email. They changed a number 9 times with Gemini and 6 times with Qwen 9B. The app warned about all 15.
- Twenty emails is a small test. Real emails are messier, so expect more mistakes than this.

The emails, the answers and every run are in [`evals`](evals).

## What it can't do

- It covers Ontario provincial highways only. Cities, other provinces and US states have their own permits.
- It can't see the weight on each axle, low bridges, road work, winter road limits or curfews.
- It prices one piece of cargo on one truck.
- It never replaces the permit office or a person's judgement. The rules were read on December 21, 2026 and can change.

## Tests

```
npm test               # rules, math, reading, database access
npm run test:browser   # the real app in Chrome: every page, phone to large screen, dark and light
npm run typecheck
```

The database tests run [`supabase/schema.sql`](supabase/schema.sql) in a small real Postgres and try to break in as an outsider.

## Where things are

| Folder | What is in it |
|---|---|
| `src/lib` | The rules, costs, past-job math, email reading and saving |
| `src/components`, `src/app` | The pages |
| `src/data` | The made-up emails, past jobs and rates |
| `evals` | The AI tests |
| `tests`, `browser-tests` | The other tests |
| `supabase` | The shared database |

Built with Next.js, React, TypeScript and Tailwind CSS.

## Credits

These projects gave ideas, but no code:

- [quoting-agent](https://github.com/alwynvanvuuren/quoting-agent): the AI reads and code sets the price, and recorded answers let the demo run without a key
- [freight-quote-assistant](https://github.com/Varad1407/freight-quote-assistant): drop any number that isn't in the email
- [freight-extract](https://github.com/zhyph/freight-extract): test on emails you haven't seen before
- [distill-ai](https://github.com/Distill-AI/distill-ai): a person reviews every quote

The rules come from Ontario's [permit page](https://www.ontario.ca/page/get-oversizeoverweight-permit) and its [guide to oversize and overweight loads](https://www.ontario.ca/page/guide-oversizeoverweight-vehicles-and-loads).

## Licence

[MIT](LICENSE)
