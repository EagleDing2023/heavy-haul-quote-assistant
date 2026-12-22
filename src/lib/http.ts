// Guards shared by the server routes.
import type { TeamSettings } from "./store/teamSettings.ts";

export function problem(status: number, message: string): Response {
  return Response.json({ error: message }, { status });
}

/** Refuses calls that come from another website open in the same browser. */
export function isFromThisApp(request: Request): boolean {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin" && site !== "none") return false;
  if (origin === null) return site !== null;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

/** In team mode only signed-in staff may use the AI, because it costs the company money. The database checks the sign-in and the team list. */
export async function isStaff(request: Request, team: TeamSettings | null): Promise<boolean> {
  if (team === null) return true;
  const proof = request.headers.get("authorization");
  if (!proof?.startsWith("Bearer ")) return false;
  try {
    const response = await fetch(`${team.url}/rest/v1/rpc/is_member`, { method: "POST", headers: { apikey: team.key, Authorization: proof, "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(5_000) });
    return response.ok && (await response.json()) === true;
  } catch {
    return false;
  }
}

/** True when the app was opened on the computer it runs on. Another website can't fake this name to reach the mailbox. */
export function isOnThisComputer(request: Request): boolean {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(request.headers.get("host") ?? "");
}

/**
 * Allows a number of calls per minute for each visitor.
 * Kept in memory, so it is a speed bump and not a wall: the spending limit on the AI key is the real protection.
 */
export function rateLimiter(perMinute: number, now: () => number = Date.now) {
  const calls = new Map<string, number[]>();
  return (who: string): boolean => {
    const recent = (calls.get(who) ?? []).filter((t) => now() - t < 60_000);
    if (calls.size > 5_000) calls.clear();
    if (recent.length >= perMinute) {
      calls.set(who, recent);
      return false;
    }
    calls.set(who, [...recent, now()]);
    return true;
  };
}

/** Reads a JSON body, but stops early when it is too big. */
export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) throw new TooBigError();
  const reader = request.body?.getReader();
  if (!reader) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new TooBigError();
    }
    parts.push(value);
  }
  return JSON.parse(new TextDecoder().decode(Buffer.concat(parts)));
}
export class TooBigError extends Error {}
