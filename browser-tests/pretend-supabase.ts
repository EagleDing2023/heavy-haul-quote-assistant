// Answers the few web calls the app makes to Supabase. Behind it is a real Postgres with the rules from supabase/schema.sql.
import { createServer } from "node:http";
import { localDatabase, type User } from "../tests/localDatabase.ts";
import { PASSWORD, SUPABASE } from "./addresses.ts";

const db = await localDatabase();
const users = new Map<string, User>();
for (const [email, member] of [["sam@haulage.example", true], ["kim@haulage.example", true], ["outsider@elsewhere.example", false]] as const) users.set(email, await db.addUser(email, member));

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const session = (user: User) => ({
  access_token: `${part({ alg: "none" })}.${part({ sub: user.id, email: user.email, exp: Math.floor(Date.now() / 1000) + 3600 })}.x`,
  token_type: "bearer", expires_in: 3600, refresh_token: user.email,
  user: { id: user.id, email: user.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-12-21T00:00:00Z" },
});

createServer((request, response) => {
  let text = "";
  request.on("data", (more) => (text += more));
  request.on("end", async () => {
    const { pathname, searchParams } = new URL(request.url ?? "/", SUPABASE);
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Headers", request.headers["access-control-request-headers"] ?? "*");
    response.setHeader("Content-Type", "application/json");
    const say = (status: number, body?: unknown) => { response.statusCode = status; response.end(body === undefined ? undefined : JSON.stringify(body)); };
    if (request.method === "OPTIONS") return say(204);
    if (pathname === "/ready") return say(200, "ready");
    const body = text ? JSON.parse(text) : {};
    if (pathname === "/auth/v1/token") {
      const user = users.get(searchParams.get("grant_type") === "password" ? body.email : body.refresh_token);
      const ok = user && (searchParams.get("grant_type") !== "password" || body.password === PASSWORD);
      return ok ? say(200, session(user)) : say(400, { error_code: "invalid_credentials", msg: "Invalid login credentials" });
    }
    if (pathname === "/auth/v1/logout") return say(204);
    if (pathname.startsWith("/rest/v1/rpc/")) {
      const token = /^Bearer .+?\.(.+?)\./.exec(request.headers.authorization ?? "")?.[1];
      const email = token ? (JSON.parse(Buffer.from(token, "base64url").toString()) as { email?: string }).email : undefined;
      const { data, error } = await db.clientFor(users.get(email ?? "") ?? null).rpc(pathname.slice("/rest/v1/rpc/".length), body);
      if (error === null) return say(200, data);
      return say(error.code === "PT409" ? 409 : error.code === "42501" ? 403 : 400, { ...error, details: null, hint: null });
    }
    say(404, {});
  });
}).listen(Number(new URL(SUPABASE).port), "127.0.0.1");
