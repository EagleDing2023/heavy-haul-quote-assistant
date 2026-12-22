// A small real Postgres that runs inside the tests, set up like a Supabase project: same roles, same default rights, same auth functions.
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import type { Database } from "../src/lib/store/team.ts";

export interface User {
  id: string;
  email: string;
}

const LIKE_SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`;

export async function localDatabase() {
  const pg = await PGlite.create();
  await pg.exec(LIKE_SUPABASE);
  await pg.exec(await readFile(new URL("../supabase/schema.sql", import.meta.url), "utf8"));

  /** Runs something the way Supabase would for this person. Null is a visitor who isn't signed in. */
  const as = <T>(user: User | null, work: (run: (sql: string, values?: unknown[]) => Promise<T[]>) => Promise<T[]>) =>
    pg.transaction(async (tx) => {
      const claims = user ? { sub: user.id, email: user.email, role: "authenticated" } : { role: "anon" };
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      await tx.exec(`set local role ${user ? "authenticated" : "anon"}`);
      return work(async (sql, values) => (await tx.query<T>(sql, values)).rows);
    });

  return {
    /** Full rights, for setting things up and for looking behind the scenes. */
    admin: <T>(sql: string, values?: unknown[]) => pg.query<T>(sql, values).then((r) => r.rows),
    as,
    async addUser(email: string, member: boolean): Promise<User> {
      const user = { id: crypto.randomUUID(), email };
      await pg.query("insert into auth.users values ($1, $2)", [user.id, email]);
      // The same line the instructions in schema.sql give.
      if (member) await pg.query("insert into private.members select id from auth.users where email = $1", [email]);
      return user;
    },
    /** The same calls the real app makes, answered by this database. */
    clientFor: (user: User | null): Database & { rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { code?: string; message: string } | null }> } => ({
      async rpc(name: string, args: Record<string, unknown>) {
        const names = Object.keys(args);
        const values = names.map((n) => (typeof args[n] === "object" && args[n] !== null ? JSON.stringify(args[n]) : args[n]));
        try {
          const [row] = await as<{ answer: unknown }>(user, (run) => run(`select public.${name}(${names.map((n, i) => `${n} => $${i + 1}`).join(", ")}) as answer`, values));
          return { data: row?.answer ?? null, error: null };
        } catch (error) {
          const { code, message } = error as { code?: string; message: string };
          return { data: null, error: { code, message } };
        }
      },
    }),
    close: () => pg.close(),
  };
}
