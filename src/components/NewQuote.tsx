"use client";
// Adds an email by pasting it, or from a saved .eml file.
import { useRef, useState } from "react";
import { useApp } from "./AppProvider.tsx";
import { Button, Heading, Icon } from "./ui.tsx";
import { fromEmailFile, fromPasted } from "../lib/mail/incoming.ts";
import { newQuote } from "../lib/quotes.ts";
import { LONGEST_EMAIL } from "../lib/reader/prompts.ts";
import type { Email } from "../lib/types.ts";

export function NewQuote({ onAdded }: { onAdded: (id: string) => void }) {
  const { change } = useApp();
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const add = (email: Email) => {
    if (email.body === "") return setError("This email has no text in it. Paste the words instead.");
    const quote = newQuote(crypto.randomUUID(), email, new Date());
    change((d) => ({ ...d, quotes: [quote, ...d.quotes] }));
    setText("");
    setError(null);
    dialog.current?.close();
    onAdded(quote.id);
  };

  return (
    <>
      <Button icon="plus" onClick={() => dialog.current?.showModal()}>New quote</Button>
      <dialog ref={dialog} aria-labelledby="new-quote" className="m-auto w-[min(42rem,calc(100vw-2rem))] border border-edge bg-page p-6 text-strong backdrop:bg-black/70" onClose={() => setError(null)}>
        <Heading id="new-quote">New quote</Heading>
        <form className="mt-5" onSubmit={(e) => { e.preventDefault(); if (text.trim() === "") setError("Paste an email first."); else add(fromPasted(text, new Date())); }}>
          <label htmlFor="paste" className="mb-1 block">Paste the customer&apos;s email</label>
          <textarea id="paste" className="field min-h-56 py-2" maxLength={LONGEST_EMAIL} value={text} onChange={(e) => setText(e.target.value)} aria-describedby="paste-help" />
          <p id="paste-help" className="mt-1 text-sm text-muted">Include the From and Subject lines if you can. For a phone call, type what the customer said.</p>
          {error && <p role="alert" className="mt-3 flex gap-2 text-bad"><Icon name="alert" className="mt-1" />{error}</p>}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button look="main" type="submit">Read this email</Button>
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 border border-edge px-3.5 hover:border-accent hover:text-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
              <Icon name="file" />Open an .eml file
              <input
                type="file" accept=".eml,message/rfc822" className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  if (file.size > 20_000_000) return setError("This file is too big. Paste the text instead.");
                  try {
                    add(await fromEmailFile(await file.arrayBuffer(), new Date()));
                  } catch {
                    setError("This file could not be read as an email. Paste the text instead.");
                  }
                }}
              />
            </label>
            <Button look="quiet" className="ml-auto" onClick={() => dialog.current?.close()}>Cancel</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
