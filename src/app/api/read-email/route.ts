// Sends one email to the AI, checks the answer against the email, and returns the result. Nothing is stored or logged.
import { isFromThisApp, isStaff, problem, rateLimiter, readJson, TooBigError } from "../../../lib/http.ts";
import { AiError, askAi, setupFromEnv } from "../../../lib/reader/askAi.ts";
import { LONGEST_EMAIL } from "../../../lib/reader/prompts.ts";
import { checkAnswer } from "../../../lib/reader/sourceCheck.ts";
import { TEAM } from "../../../lib/store/teamSettings.ts";
import { emailSchema } from "../../../lib/types.ts";

export const maxDuration = 60;

const perVisitor = rateLimiter(12);
const everyone = rateLimiter(60);

export async function POST(request: Request) {
  if (!isFromThisApp(request)) return problem(403, "This only works from inside the app.");
  const setup = setupFromEnv(process.env);
  if (setup === null) return problem(503, "No AI is set up. You can type the details in yourself.");

  let body: unknown;
  try {
    body = await readJson(request, 100_000);
  } catch (error) {
    return error instanceof TooBigError ? problem(413, "This email is too long.") : problem(400, "The request was not valid.");
  }
  const email = emailSchema.safeParse(body);
  if (!email.success) return problem(400, "The request was not valid.");
  if (email.data.body.trim() === "") return problem(400, "The email is empty.");
  if (email.data.body.length > LONGEST_EMAIL) return problem(413, `This email is too long. The limit is ${LONGEST_EMAIL.toLocaleString("en-CA")} characters. Remove the oldest messages and try again.`);

  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!perVisitor(visitor) || !everyone("all")) return problem(429, "Too many emails at once. Wait a minute and try again.");
  if (!(await isStaff(request, TEAM))) return problem(401, "Sign in to use the AI.");

  try {
    return Response.json(checkAnswer(email.data, await askAi(email.data, setup, "rules", 55_000), setup.model));
  } catch (error) {
    if (error instanceof AiError) return problem(error.kind === "slow" ? 504 : 502, error.message);
    return problem(500, "Something went wrong while reading the email. Try again.");
  }
}
