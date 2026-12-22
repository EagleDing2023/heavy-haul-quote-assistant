"use client";
// Team mode: staff sign in, and everyone shares one database.
import { createClient, type Session } from "@supabase/supabase-js";
import { Fragment, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Button, Heading } from "./ui.tsx";
import type { Store } from "../lib/store/store.ts";
import { teamStore } from "../lib/store/team.ts";
import type { TeamSettings } from "../lib/store/teamSettings.ts";

interface SignedIn {
  store: Store;
  headers: () => Promise<Record<string, string>>;
  signOut: ReactNode;
}

/** Lets a small save finish even when the page is being closed. Browsers only allow this below 64 kB. */
const patientFetch: typeof fetch = (input, init) => fetch(input, { ...init, keepalive: typeof init?.body === "string" && init.body.length < 60_000 });

export default function Team({ settings, header, children }: { settings: TeamSettings; header: ReactNode; children: (team: SignedIn) => ReactNode }) {
  const [client] = useState(() => createClient(settings.url, settings.key, { global: { fetch: patientFetch } }));
  /** Undefined until the browser has checked for an earlier sign-in. */
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    const { data } = client.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, [client]);

  const userId = session?.user.id;
  const team = useMemo(() => userId === undefined ? null : {
    store: teamStore({ rpc: (name, args) => client.rpc(name, args) }),
    headers: async () => ({ Authorization: `Bearer ${(await client.auth.getSession()).data.session?.access_token ?? ""}` }),
  }, [client, userId]);

  if (session === undefined) return <>{header}<p className="p-8 text-muted">Loading…</p></>;
  if (team === null) {
    const signIn = async (email: string, password: string) => {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error === null) return null;
      if (error.code === "invalid_credentials") return "That email and password don't match.";
      if (error.status === 429) return "Too many tries. Wait a few minutes.";
      return "Can't sign in right now. Check your internet connection and try again.";
    };
    return <>{header}<SignIn signIn={signIn} /></>;
  }
  const signOut = (
    <button type="button" className="text-sm text-muted hover:text-accent" title={`Signed in as ${session?.user.email ?? ""}`} onClick={() => void client.auth.signOut({ scope: "local" })}>
      Sign out
    </button>
  );
  return <Fragment key={userId}>{children({ ...team, signOut })}</Fragment>;
}

function SignIn({ signIn }: { signIn: (email: string, password: string) => Promise<string | null> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(await signIn(String(form.get("email")).trim(), String(form.get("password"))));
    setBusy(false);
  };
  return (
    <main id="main" className="mx-auto max-w-sm px-4 py-16">
      <Heading level={1}>Sign in</Heading>
      <form className="mt-8 space-y-5" onSubmit={(e) => void submit(e)}>
        <div>
          <label htmlFor="email" className="mb-1 block text-muted">Email</label>
          <input id="email" name="email" type="email" autoComplete="username" required className="field" />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block text-muted">Password</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required className="field" />
        </div>
        {error && <p role="alert" className="text-bad">{error}</p>}
        <Button look="main" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
      </form>
      <p className="mt-6 text-muted">No account yet? Ask the person who set up the app.</p>
    </main>
  );
}
