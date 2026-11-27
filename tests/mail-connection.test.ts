import { test } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { createRequire } from "node:module";
import { checkMailbox } from "../lib/pure.ts";

const nodemailer = createRequire(import.meta.url)("nodemailer");

/** A tiny mail server on this computer: accepts only user "me@x.test" / "right", or never answers at all. */
function fakeSmtp(mode: "ok" | "silent") {
  const server = net.createServer((sock) => {
    if (mode === "silent") return; // takes the connection, then says nothing
    sock.write("220 fake ESMTP\r\n");
    sock.on("data", (buf) => {
      for (const line of buf.toString().split("\r\n").filter(Boolean)) {
        if (/^EHLO/i.test(line)) sock.write("250-fake\r\n250 AUTH PLAIN LOGIN\r\n");
        else if (/^AUTH PLAIN /i.test(line)) sock.write(Buffer.from(line.slice(11), "base64").toString() === "\0me@x.test\0right" ? "235 ok\r\n" : "535 5.7.8 Authentication credentials invalid\r\n");
        else if (/^QUIT/i.test(line)) { sock.write("221 bye\r\n"); sock.end(); }
        else sock.write("250 ok\r\n");
      }
    });
  });
  return new Promise<{ port: number; close: () => void }>((r) => server.listen(0, "127.0.0.1", () => r({ port: (server.address() as net.AddressInfo).port, close: () => server.close() })));
}
const transport = (port: number, pass: string) => nodemailer.createTransport({ host: "127.0.0.1", port, secure: false, ignoreTLS: true, auth: { user: "me@x.test", pass }, connectionTimeout: 2000, greetingTimeout: 2000 });

test("mail connection check: right login passes, wrong password and a silent server are caught", async () => {
  const srv = await fakeSmtp("ok"), quiet = await fakeSmtp("silent");
  try {
    assert.equal(await checkMailbox(() => transport(srv.port, "right").verify()), null);
    assert.match(String(await checkMailbox(() => transport(srv.port, "wrong").verify())), /535|credentials/i);
    const t0 = Date.now();
    assert.match(String(await checkMailbox(() => transport(quiet.port, "right").verify(), 800)), /no answer|timeout/i);
    assert.ok(Date.now() - t0 < 1500, "gives up on time");
    assert.ok(await checkMailbox(() => transport(1, "right").verify()), "closed port is reported");
  } finally { srv.close(); quiet.close(); }
});
