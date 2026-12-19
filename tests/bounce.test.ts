import { test } from "node:test";
import assert from "node:assert/strict";
import { imapProblem, parseBounce, missingRecipient } from "../lib/bounce-parse.ts";

test("recipient suppression distinguishes a missing mailbox from provider policy and quota refusals", () => {
  assert.equal(missingRecipient("550 5.1.1 The email account that you tried to reach does not exist"), true);
  assert.equal(missingRecipient("550 5.7.1 Message rejected by policy"), false);
  assert.equal(missingRecipient("552 5.2.2 mailbox full"), false);
  assert.equal(missingRecipient("550 relay access denied"), false);
});

const postfix = [
  "From: MAILER-DAEMON@mx.hostinger.com (Mail Delivery System)",
  "Subject: Undelivered Mail Returned to Sender",
  "Message-ID: <ndr-1@mx.hostinger.com>",
  "Content-Type: multipart/report; report-type=delivery-status; boundary=\"b1\"",
  "",
  "--b1",
  "Content-Type: text/plain",
  "",
  "This is the mail system at host mx.hostinger.com. Your message could not be delivered.",
  "--b1",
  "Content-Type: message/delivery-status",
  "",
  "Final-Recipient: rfc822; Student.Missing@gmail.com",
  "Action: failed",
  "Status: 5.1.1",
  "Diagnostic-Code: smtp; 550-5.1.1 The email account that you tried to reach does",
  "  not exist. Please try double-checking the recipient's email address",
  "--b1",
  "Content-Type: text/rfc822-headers",
  "",
  "Message-ID: <abc-123@admissions.example.in>",
  "To: student.missing@gmail.com",
  "--b1--",
].join("\r\n");

test("a Postfix bounce gives the address, the original id and a hard bounce", () => {
  const b = parseBounce(postfix)!;
  assert.deepEqual(b.recipients, ["student.missing@gmail.com"]);
  assert.ok(b.ids.includes("<abc-123@admissions.example.in>"));
  assert.equal(b.status, "5.1.1");
  assert.equal(b.hard, true);
  assert.equal(b.delayed, false);
  assert.match(b.reason, /does not exist/); // folded header lines are joined
});

test("a policy block is a failure that can be resent, not a bounce", () => {
  const b = parseBounce(postfix.replace("Status: 5.1.1", "Status: 5.7.1").replace(/Diagnostic-Code:[^\r]*\r\n[^\r]*/, "Diagnostic-Code: smtp; 550 5.7.1 Message rejected as spam"))!;
  assert.equal(b.hard, false);
  assert.match(b.reason, /spam/);
});

test("a 'still trying' notice is marked delayed", () => {
  const b = parseBounce(postfix.replace("Action: failed", "Action: delayed").replace("Status: 5.1.1", "Status: 4.4.1"))!;
  assert.equal(b.delayed, true);
  assert.equal(b.hard, false);
});

test("a Gmail-style notice with X-Failed-Recipients is read", () => {
  const raw = ["From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>", "Subject: Delivery Status Notification (Failure)", "X-Failed-Recipients: nobody@example.com", "", "Address not found. 550 5.1.1 user unknown"].join("\r\n");
  const b = parseBounce(raw)!;
  assert.deepEqual(b.recipients, ["nobody@example.com"]);
  assert.equal(b.hard, true);
});

test("ordinary mail is never taken for a bounce", () => {
  assert.equal(parseBounce(["From: Ravi <ravi@example.com>", "Subject: Fee details please", "", "Hello, my payment failed, what to do?"].join("\r\n")), null);
  assert.equal(parseBounce(["From: postmaster@example.com", "Subject: Your weekly report", "", "All good."].join("\r\n")), null);
});

test("mailbox errors are explained in plain words", () => {
  // Shapes captured from imapflow 2.11 against imap.hostinger.com (wrong password) and an unknown host.
  assert.match(imapProblem({ message: "Command failed", authenticationFailed: true, responseText: "Authentication failed." }, "imap.hostinger.com"), /refused the email and password/);
  assert.match(imapProblem({ message: "getaddrinfo ENOTFOUND imap.x.invalid", code: "ENOTFOUND" }, "imap.x.invalid"), /imap\.x\.invalid was not found/);
  assert.match(imapProblem({ message: "Socket timeout" }, "imap.example.com"), /did not answer on port 993/);
  assert.equal(imapProblem({ message: "Command failed", responseText: "Mailbox is locked" }, "h"), "Mailbox is locked");
});

test("a final MailChannels full-inbox failure is recorded without suppressing the recipient", () => {
  const raw = postfix.replace("Status: 5.1.1", "Status: 4.2.2")
    .replace(/Diagnostic-Code:[^\r]*\r\n[^\r]*/, "Diagnostic-Code: smtp; 452-4.2.2 The recipient's inbox is out of storage space.");
  const b = parseBounce(raw)!;
  assert.equal(b.status, "4.2.2");
  assert.equal(b.delayed, false);
  assert.equal(b.hard, false);
  assert.match(b.reason, /out of storage space/);
  const pending = parseBounce(raw.replace("Action: failed", "Action: delayed"))!;
  assert.equal(pending.delayed, true);
  assert.equal(pending.hard, false);
  const unspecified = parseBounce(raw.replace("Action: failed\r\n", ""))!;
  assert.equal(unspecified.delayed, true);
});

test("a terminal transient DNS or mailbox refusal is a failure, not a permanent suppression", () => {
  for (const [status, diagnostic] of [
    ["4.4.3", "X-Postfix; Host or domain name not found"],
    ["4.7.1", "smtp; 450 4.7.1 mailbox unavailable"],
  ]) {
    const b = parseBounce(postfix.replace("Status: 5.1.1", `Status: ${status}`)
      .replace(/Diagnostic-Code:[^\r]*\r\n[^\r]*/, `Diagnostic-Code: ${diagnostic}`))!;
    assert.equal(b.delayed, false);
    assert.equal(b.hard, false);
  }
});
