// Brings in new emails, and saves approved replies as drafts. Works only on the computer the app runs on.
import { isFromThisApp, isOnThisComputer, problem, rateLimiter, readJson, TooBigError } from "../../../lib/http.ts";
import { draftSchema } from "../../../lib/mail/draft.ts";
import { MailboxError, mailboxFromEnv, newEmails, saveDraft, type MailboxSetup } from "../../../lib/mail/mailbox.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const limit = rateLimiter(30);
const OLDEST_DAYS = 14;
/** The first check brings in a few days, not the whole mailbox. */
const FIRST_DAYS = 3;
const DAY = 86_400_000;

function setupFor(request: Request): MailboxSetup | Response {
  if (!isFromThisApp(request) || !isOnThisComputer(request)) return problem(403, "The mailbox only works from the computer the app runs on.");
  if (!limit("all")) return problem(429, "Too many checks at once. Wait a minute and try again.");
  return mailboxFromEnv(process.env) ?? problem(503, "No mailbox is set up.");
}

const failed = (error: unknown) => problem(502, error instanceof MailboxError ? error.message : "Something went wrong with the mailbox. Try again.");

export async function GET(request: Request) {
  const setup = setupFor(request);
  if (setup instanceof Response) return setup;
  const now = new Date();
  const asked = Date.parse(new URL(request.url).searchParams.get("since") ?? "");
  const since = Number.isNaN(asked) ? now.getTime() - FIRST_DAYS * DAY : Math.max(asked, now.getTime() - OLDEST_DAYS * DAY);
  try {
    return Response.json(await newEmails(setup, new Date(since), now));
  } catch (error) {
    return failed(error);
  }
}

export async function POST(request: Request) {
  const setup = setupFor(request);
  if (setup instanceof Response) return setup;
  let body: unknown;
  try {
    body = await readJson(request, 200_000);
  } catch (error) {
    return error instanceof TooBigError ? problem(413, "This reply is too long.") : problem(400, "The request was not valid.");
  }
  const draft = draftSchema.safeParse(body);
  if (!draft.success) return problem(400, "The draft needs a valid email address and some text.");
  try {
    await saveDraft(setup, draft.data, new Date());
    return Response.json({ saved: true });
  } catch (error) {
    return failed(error);
  }
}
