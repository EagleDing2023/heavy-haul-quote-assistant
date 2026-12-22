import { describe, expect, it } from "vitest";
import { fromEmailFile, fromPasted, htmlToText } from "../src/lib/mail/incoming.ts";

const now = new Date("2026-12-21T18:00:00Z");

describe("pasted emails", () => {
  it("uses the header lines Outlook copies", () => {
    const mail = fromPasted("From: Dana Whitlock <dana@pellworth.example>\r\nSent: December 20, 2026 9:15 AM\r\nTo: Quotes <quotes@ours.example>\r\nSubject: Transformer\r\n\r\nWidth 4.7 m\r\nThanks", now);
    expect(mail).toMatchObject({ fromName: "Dana Whitlock", fromEmail: "dana@pellworth.example", subject: "Transformer", body: "Width 4.7 m\nThanks", messageId: null });
    expect(new Date(mail.receivedAt).getFullYear()).toBe(2026);
    expect(mail.receivedAt).not.toBe(now.toISOString());
  });
  it("understands an address with no name, and Outlook's mailto style", () => {
    expect(fromPasted("From: a@b.example\nSubject: x\n\nHi", now)).toMatchObject({ fromName: "", fromEmail: "a@b.example" });
    expect(fromPasted("From: Al [mailto:al@b.example]\nSubject: x\n\nHi", now)).toMatchObject({ fromName: "Al", fromEmail: "al@b.example" });
  });
  it("keeps everything when there are no header lines", () => {
    const text = "To: move a tank\nfrom Sarnia to Thunder Bay";
    expect(fromPasted(text, now)).toMatchObject({ fromName: "", subject: "", receivedAt: now.toISOString() });
    expect(fromPasted("Need a price for a tank.\nFrom: Sarnia\nTo: Thunder Bay", now).body).toContain("Need a price for a tank.");
    expect(fromPasted("Need a price for a tank.\nFrom: Sarnia\nTo: Thunder Bay", now).body).toContain("From: Sarnia");
  });
  it("copes with an unreadable date and empty text", () => {
    expect(fromPasted("From: a@b.example\nSent: sometime\n\nHi", now).receivedAt).toBe(now.toISOString());
    expect(fromPasted("   ", now).body).toBe("");
  });
});

describe("email files", () => {
  it("prefers the plain words over the HTML version", async () => {
    const raw = 'From: A <a@b.example>\r\nSubject: S\r\nMessage-ID: <1@b>\r\nContent-Type: multipart/alternative; boundary="x"\r\n\r\n--x\r\nContent-Type: text/plain\r\n\r\nplain words\r\n--x\r\nContent-Type: text/html\r\n\r\n<b>html</b>\r\n--x--';
    expect(await fromEmailFile(raw, now)).toMatchObject({ body: "plain words", messageId: "<1@b>", receivedAt: now.toISOString() });
  });
  it("doesn't break on a file that isn't an email", async () => expect((await fromEmailFile("just some text", now)).fromEmail).toBe(""));
});

describe("HTML to words", () => {
  it("drops scripts, styles, comments and hidden pictures", () => {
    expect(htmlToText('<style>x</style><script>steal()</script><!-- hidden --><p>Width&nbsp;4 m<img src="https://track.example/x.gif"></p><p>Two&amp;three</p>')).toBe("Width 4 m\nTwo&three");
  });
  it("keeps table cells and list items apart", () => {
    expect(htmlToText("<table><tr><td>Width</td><td>4 m</td></tr><tr><td>Weight</td><td>60 t</td></tr></table><ul><li>a</li><li>b</li></ul>")).toBe("Width 4 m\nWeight 60 t\n\n- a\n- b");
  });
  it("turns character codes into characters, once", () => {
    expect(htmlToText("5 &lt; 6 &#233; &#x2032; &amp;lt;")).toBe("5 < 6 é ′ &lt;");
    expect(htmlToText("&#99999999; &unknown;")).toBe("&unknown;");
  });
});
