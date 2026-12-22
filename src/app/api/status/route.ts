import { aiStatus } from "../../../lib/aiStatus.ts";
import { isOnThisComputer } from "../../../lib/http.ts";
import { mailboxFromEnv } from "../../../lib/mail/mailbox.ts";
import { setupFromEnv } from "../../../lib/reader/askAi.ts";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return Response.json({ ai: await aiStatus(setupFromEnv(process.env)), mailbox: isOnThisComputer(request) && mailboxFromEnv(process.env) !== null });
}
