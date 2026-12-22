// Team mode against a real Postgres: who may see what, and what happens when two people change the same thing.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isStaff } from "../src/lib/http.ts";
import { exampleData, sampleQuotes, type AppData } from "../src/lib/store/appData.ts";
import { teamStore } from "../src/lib/store/team.ts";
import type { Quote } from "../src/lib/types.ts";
import { localDatabase, type User } from "./localDatabase.ts";

let db: Awaited<ReturnType<typeof localDatabase>>;
let sam: User, kim: User, outsider: User;
beforeAll(async () => {
  db = await localDatabase();
  sam = await db.addUser("sam@haulage.example", true);
  kim = await db.addUser("kim@haulage.example", true);
  outsider = await db.addUser("outsider@elsewhere.example", false);
});
afterAll(() => db.close());
beforeEach(() => db.admin("delete from public.records"));

const [first, second] = sampleQuotes() as [Quote, Quote];
const open = async (user: User | null) => {
  const store = teamStore(db.clientFor(user));
  return { store, data: (await store.load()).data };
};
const withQuotes = (data: AppData, ...quotes: Quote[]): AppData => ({ ...data, quotes });
const priced = (q: Quote, cents: number): Quote => ({ ...q, finalPriceCents: cents });

describe("who may see and change the team's data", () => {
  beforeEach(async () => {
    const { store, data } = await open(sam);
    expect(await store.save(data, withQuotes(data, first))).toBe("saved");
  });

  it("the team shares everything", async () => {
    expect((await open(kim)).data.quotes).toEqual([first]);
  });
  it("someone with an account, but not on the list, gets nothing", async () => {
    await expect(open(outsider)).rejects.toThrow(/isn't on the team list/);
    expect(await db.as(outsider, (run) => run("select * from public.records"))).toEqual([]);
    expect(await db.as(outsider, (run) => run("update public.records set data = null returning id"))).toEqual([]);
    await expect(db.as(outsider, (run) => run("insert into public.records (kind, id, data) values ('quote', 'x', '{}')"))).rejects.toThrow(/row-level security/);
    expect((await db.clientFor(outsider).rpc("save_records", { changes: [{ kind: "quote", id: "x", data: {}, version: 0 }] })).error?.code).toBe("42501");
    expect((await db.clientFor(outsider).rpc("is_member", {})).data).toBe(false);
  });
  it("someone who isn't signed in can't even ask", async () => {
    await expect(db.as(null, (run) => run("select * from public.records"))).rejects.toThrow(/permission denied/);
    for (const [name, args] of [["load_records", {}], ["is_member", {}], ["save_records", { changes: [] }]] as const) {
      expect((await db.clientFor(null).rpc(name, args)).error, name).toMatchObject({ code: "42501", message: `permission denied for function ${name}` });
    }
  });
  it("nobody can read the team list, or put themselves on it", async () => {
    for (const user of [sam, outsider, null]) {
      await expect(db.as(user, (run) => run("select * from private.members"))).rejects.toThrow(/permission denied/);
    }
    await expect(db.as(outsider, (run) => run(`insert into private.members values ('${outsider.id}')`))).rejects.toThrow(/permission denied/);
  });
  it("records can't be wiped for good, not even by the team", async () => {
    await expect(db.as(sam, (run) => run("delete from public.records"))).rejects.toThrow(/permission denied/);
  });
  it("the database itself writes down who made a change", async () => {
    await db.as(kim, (run) => run("update public.records set changed_by = 'someone.else@haulage.example', version = 99, changed_at = '2000-01-01'"));
    const [row] = await db.admin<{ changed_by: string; version: number; recent: boolean }>("select changed_by, version, changed_at > now() - interval '1 minute' as recent from public.records where kind = 'quote'");
    expect(row).toEqual({ changed_by: "kim@haulage.example", version: 2, recent: true });
  });
  it("removing someone from the list shuts them out at once", async () => {
    const temp = await db.addUser("temp@haulage.example", true);
    expect((await open(temp)).data.quotes).toHaveLength(1);
    await db.admin("delete from auth.users where id = $1", [temp.id]);
    await expect(open(temp)).rejects.toThrow(/isn't on the team list/);
  });
});

describe("working together", () => {
  it("starts empty, with the example rates and jobs, and saves none of those", async () => {
    const { store, data } = await open(sam);
    expect(data).toEqual({ ...exampleData(), quotes: [] });
    expect(await store.save(data, { ...data })).toBe("saved");
    expect(await db.admin("select * from public.records")).toEqual([]);
  });

  it("shows a colleague's change at the next look, and redraws nothing when nothing changed", async () => {
    const mine = await open(sam);
    const yours = await open(kim);
    const added = withQuotes(mine.data, first);
    expect(await mine.store.save(mine.data, added)).toBe("saved");
    expect((await mine.store.load()).data).toBe(added);
    const news = (await yours.store.load()).data;
    expect(news.quotes).toEqual([first]);
    expect((await yours.store.load()).data).toBe(news);
  });

  it("two people can change different quotes at the same time", async () => {
    const mine = await open(sam);
    const both = withQuotes(mine.data, first, second);
    await mine.store.save(mine.data, both);
    const yours = await open(kim);
    expect(await mine.store.save(both, withQuotes(both, priced(first, 500_000), second))).toBe("saved");
    expect(await yours.store.save(yours.data, { ...yours.data, quotes: yours.data.quotes.map((q) => (q.id === second.id ? priced(q, 900_000) : q)) })).toBe("saved");
    const all = (await open(sam)).data.quotes;
    expect(all.find((q) => q.id === first.id)?.finalPriceCents).toBe(500_000);
    expect(all.find((q) => q.id === second.id)?.finalPriceCents).toBe(900_000);
  });

  it("never overwrites a colleague's newer price", async () => {
    const mine = await open(sam);
    const start = withQuotes(mine.data, first);
    await mine.store.save(mine.data, start);
    const yours = await open(kim);
    expect(await yours.store.save(yours.data, withQuotes(yours.data, priced(first, 700_000)))).toBe("saved");
    expect(await mine.store.save(start, withQuotes(start, priced(first, 650_000)))).toBe("outdated");
    const newest = (await mine.store.load()).data;
    expect(newest.quotes[0]!.finalPriceCents).toBe(700_000);
    expect(await mine.store.save(newest, withQuotes(newest, priced(newest.quotes[0]!, 650_000)))).toBe("saved");
  });

  it("still notices the clash when the news arrived but was not shown yet", async () => {
    const mine = await open(sam);
    const start = withQuotes(mine.data, first);
    await mine.store.save(mine.data, start);
    const yours = await open(kim);
    await yours.store.save(yours.data, withQuotes(yours.data, priced(first, 700_000)));
    await mine.store.load(); // Loaded in the background while Sam was typing, so the screen still shows "start".
    expect(await mine.store.save(start, withQuotes(start, priced(first, 650_000)))).toBe("outdated");
  });

  it("saves all of a change or none of it", async () => {
    const mine = await open(sam);
    const start = withQuotes(mine.data, first);
    await mine.store.save(mine.data, start);
    const yours = await open(kim);
    await yours.store.save(yours.data, withQuotes(yours.data, priced(first, 700_000)));
    expect(await mine.store.save(start, withQuotes(start, priced(first, 1), second))).toBe("outdated");
    expect((await open(kim)).data.quotes.map((q) => q.id)).toEqual([first.id]);
  });

  it("a deleted quote disappears for everyone, and undo brings it back", async () => {
    const mine = await open(sam);
    const start = withQuotes(mine.data, first, second);
    await mine.store.save(mine.data, start);
    const yours = await open(kim);
    const without = withQuotes(start, second);
    expect(await mine.store.save(start, without)).toBe("saved");
    expect((await yours.store.load()).data.quotes.map((q) => q.id)).toEqual([second.id]);
    expect(await mine.store.save(without, withQuotes(without, first, second))).toBe("saved");
    expect((await yours.store.load()).data.quotes).toHaveLength(2);
  });

  it("handles thousands of imported jobs, and undoing the import", async () => {
    const mine = await open(sam);
    const jobs = Array.from({ length: 2_500 }, (_, i) => ({ ...mine.data.pastJobs[i % 40]!, id: `import-${i}` }));
    const imported = { ...mine.data, pastJobs: jobs, usingExampleJobs: false };
    expect(await mine.store.save(mine.data, imported)).toBe("saved");
    const yours = await open(kim);
    expect(yours.data).toMatchObject({ usingExampleJobs: false });
    expect(yours.data.pastJobs).toHaveLength(2_500);
    expect(await mine.store.save(imported, { ...imported, pastJobs: exampleData().pastJobs, usingExampleJobs: true })).toBe("saved");
    expect((await yours.store.load()).data).toMatchObject({ usingExampleJobs: true, pastJobs: exampleData().pastJobs });
    expect(await db.admin("select id from public.records where kind = 'past job' and id not like 'import-%'")).toEqual([]);
  });

  it("leaves out a record it can't read, says so, and never deletes it", async () => {
    await db.as(sam, (run) => run("insert into public.records (kind, id, data) values ('quote', 'from-a-newer-app', '{\"shape\":\"unknown\"}')"));
    const store = teamStore(db.clientFor(sam));
    const { data, problem } = await store.load();
    expect(problem).toMatch(/1 saved record could not be read/);
    expect(await store.save(data, withQuotes(data, first))).toBe("saved");
    expect(await db.admin("select data from public.records where id = 'from-a-newer-app'")).toEqual([{ data: { shape: "unknown" } }]);
  });

  it("explains problems in plain words", async () => {
    const failing = (error: { code?: string; message: string }) => teamStore({ rpc: async () => ({ data: null, error }) });
    await expect(failing({ message: "TypeError: Failed to fetch" }).load()).rejects.toThrow(/Can't reach the team's database/);
    await expect(failing({ code: "PGRST202", message: "Could not find the function" }).load()).rejects.toThrow(/isn't set up yet/);
    await expect(failing({ code: "PGRST303", message: "JWT expired" }).load()).rejects.toThrow(/sign in again/);
    await expect(failing({ code: "PGRST301", message: "No suitable key or wrong key type" }).load()).rejects.toThrow(/sign in again/);
    const data = exampleData();
    expect(await failing({ message: "fetch failed" }).save(data, withQuotes(data, first))).toEqual({ problem: expect.stringMatching(/isn't saved yet/) });
  });
});

describe("the AI in team mode", () => {
  const request = (headers: Record<string, string> = {}) => new Request("http://127.0.0.1:3000/api/read-email", { method: "POST", headers });
  it("is open in normal mode, and refuses anyone without a sign-in in team mode", async () => {
    expect(await isStaff(request(), null)).toBe(true);
    const nowhere = { url: "http://127.0.0.1:1", key: "k" };
    expect(await isStaff(request(), nowhere)).toBe(false);
    expect(await isStaff(request({ authorization: "Bearer x" }), nowhere)).toBe(false);
  });
});
