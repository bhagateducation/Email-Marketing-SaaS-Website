import { test } from "node:test";
import assert from "node:assert/strict";
import { Imap, imapDate } from "../lib/imap.ts";

type Inner = { buf: Buffer; until: (tag: string | null) => Promise<Buffer>; drain: () => void; cmd: (t: string) => Promise<Buffer> };

test("a literal that contains a fake end line does not end the answer early", async () => {
  const im = new Imap(), x = im as unknown as Inner;
  const body = "Subject: hi\r\nA1 OK not the end\r\n";
  const p = x.until("A1");
  x.buf = Buffer.from(`* 1 FETCH (UID 7 BODY[]<0> {${Buffer.byteLength(body)}}\r\n${body})\r\n`);
  x.drain();
  let done = false; p.then(() => { done = true; });
  await new Promise((r) => setImmediate(r));
  assert.equal(done, false);
  x.buf = Buffer.concat([x.buf, Buffer.from("A1 OK FETCH completed\r\n")]);
  x.drain();
  assert.match((await p).toString(), /A1 OK FETCH completed\r\n$/);
});

test("a refused command fails with the server's reason", async () => {
  const im = new Imap(), x = im as unknown as Inner;
  const p = x.until("A2");
  x.buf = Buffer.from("A2 NO [AUTHENTICATIONFAILED] Invalid credentials\r\n");
  x.drain();
  await assert.rejects(p, /Invalid credentials/);
});

test("fetch returns exactly the message bytes, search returns the uids", async () => {
  const im = new Imap(), x = im as unknown as Inner;
  const body = "From: MAILER-DAEMON\r\nSubject: Undelivered ₹ mail\r\n\r\nbody";
  x.cmd = async (t) => t.startsWith("UID FETCH")
    ? Buffer.concat([Buffer.from(`* 3 FETCH (UID 9 BODY[]<0> {${Buffer.byteLength(body)}}\r\n`), Buffer.from(body), Buffer.from(")\r\nA3 OK done\r\n")])
    : Buffer.from("* SEARCH 4 9 12\r\nA4 OK done\r\n");
  assert.equal(await im.fetch(9), body);
  assert.deepEqual(await im.search("ALL"), [4, 9, 12]);
});

test("quoting and dates follow IMAP rules", () => {
  assert.equal(Imap.quote('pa"ss\\word'), '"pa\\"ss\\\\word"');
  assert.throws(() => Imap.quote("a\r\nb"));
  assert.equal(imapDate(new Date("2026-11-04T10:00:00Z")), "4-Nov-2026");
});
