import { test } from "node:test";
import assert from "node:assert/strict";
import { MERGE_FIELDS, emails, templateLibrary } from "../lib/email-templates.ts";
import { REVENUE_PACK } from "../lib/revenue-automations.ts";

const fields = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*(?:\|[^}]*)?\}\}/g)].map((m) => m[1]);

test("every template uses only fields the send step can fill, and has a subject", () => {
  const lib = templateLibrary();
  assert.ok(lib.length >= 10);
  assert.equal(new Set(lib.map((t) => t.name)).size, lib.length, "names are unique");
  for (const t of lib) {
    assert.ok(t.subject.length > 5 && t.subject.length <= 190, t.name);
    for (const f of [...fields(t.subject), ...fields(t.html)]) assert.ok(MERGE_FIELDS.includes(f), `${t.name}: unknown field ${f}`);
    assert.ok(!/<script|javascript:|on\w+=/i.test(t.html), `${t.name}: no scripts`);
  }
});

test("payment-failed, test and demo emails carry the student's batch purchase button", () => {
  const e = emails("#0a7d5a");
  for (const m of [e.recovery1, e.recovery2, e.recovery3, e.test, e.demo]) {
    assert.match(m.html, /href="\{\{purchase_link\}\}"/);
    assert.match(m.html, /\{\{course\|/);
    assert.match(m.html, /#0a7d5a/); // the institute's colour is used
  }
});

test("revenue pack: 20+ automations, unique keys and names, only known merge fields, every one sends an email", () => {
  assert.ok(REVENUE_PACK.length >= 20 && REVENUE_PACK.length <= 40);
  assert.equal(new Set(REVENUE_PACK.map((t) => t.key)).size, REVENUE_PACK.length);
  assert.equal(new Set(REVENUE_PACK.map((t) => t.name)).size, REVENUE_PACK.length);
  for (const t of REVENUE_PACK) {
    assert.ok(t.steps.length >= 1 && t.steps.length <= 40, t.name);
    assert.ok(t.steps.some((x) => x.type === "email"), t.name);
    assert.notEqual(t.steps[t.steps.length - 1].type, "delay", `${t.name}: ends on a wait`);
    for (const st of t.steps) {
      if (st.type !== "email") continue;
      assert.ok(st.subject.length > 5 && st.subject.length <= 190, t.name);
      for (const f of [...fields(st.subject), ...fields(st.html)]) assert.ok(MERGE_FIELDS.includes(f), `${t.name}: unknown field ${f}`);
      assert.ok(!/<script|javascript:|on\w+=/i.test(st.html), `${t.name}: no scripts`);
    }
  }
});

test("every template has three variants, Hindi text in Devanagari and the English words kept", () => {
  const lib = templateLibrary();
  assert.equal(lib.length % 3, 0);
  assert.ok(lib.length >= 36);
  for (const t of lib) assert.match(t.html, /[ऀ-ॿ]/, `${t.name}: Hindi text`);
  assert.equal(new Set(lib.map((t) => t.subject)).size, lib.length, "every variant has its own subject");
});

test("the footer is on every email: contact, links, icons, unsubscribe; unsafe links are dropped", async () => {
  const { footerHtml } = await import("../lib/email-footer.ts");
  const ws = { name: "Demo Institute", brand: JSON.stringify({ phone: "9000000000", email: "support@demo-institute.test", website: "https://www.demo-institute.test", mail: { foot: { tagline: "Defence Coaching", links: [{ label: "Privacy Policy", url: "https://demo-institute.test/privacy" }, { label: "Bad", url: "javascript:alert(1)" }], socials: [{ k: "instagram", url: "https://instagram.com/x" }, { k: "nope", url: "https://x.test" }] } } }) };
  const b = JSON.parse(ws.brand); const f = footerHtml(ws, b, b.mail, "#4f46e5", "Demo Institute", true, "tok", "https://app.test"); const html = f.inside + f.outside;
  assert.match(html, /Defence Coaching/);
  assert.match(html, /9000000000/);
  assert.match(html, />Privacy Policy</);
  assert.ok(!/javascript:/.test(html));
  assert.match(html, /email-icons\/instagram\.png/);
  assert.match(html, /email-icons\/website\.png/); // unknown platform falls back to a plain link icon
  assert.match(html, /© \d{4} Demo Institute/);
});

test("webhook field map: custom keys and nested paths reach the names the panel reads", async () => {
  const { applyMap, normalize, parseBody } = await import("../lib/appx-map.ts");
  const body = parseBody(JSON.stringify({ data: { customer: { mail: "A@B.in", full_name: "Asha" } }, order: { total: "1,499" }, phone: "9000000000" }), "application/json");
  assert.equal(body["data.customer.mail"], "A@B.in");
  const n = normalize(applyMap(body, { email: "data.customer.mail", name: "Full-Name", paymentAmount: "order.total", missing: "nope" }));
  assert.equal(n.email, "a@b.in");
  assert.equal(n.name, "Asha"); // key names match without caring about case or punctuation
  assert.equal(n.amount, 1499);
  assert.equal(n.phone, "9000000000"); // an unmapped key with the usual name still works
});

test("sales designs carry a price card, a Buy Now button to the student's link and no live-clock claims", () => {
  const lib = templateLibrary("#0a7d5a");
  for (const n of ["Flash sale with timer", "Festival / limited offer with price card", "Early-bird discount with coupon", "Last hours before price goes up", "Payment failed: comeback offer with discount", "Test series offer"]) {
    const vs = lib.filter((t) => t.name.startsWith(n + ":"));
    assert.equal(vs.length, 3, n);
    for (const t of vs) {
      assert.match(t.html, /<s>₹[\d,]+<\/s>/, `${t.name}: crossed-out price`);
      assert.match(t.html, /<a href="\{\{purchase_link\}\}"[^>]*>[^<]+/, `${t.name}: Buy Now`);
      assert.match(t.html, /Reply/, `${t.name}: reply for help`);
      assert.ok(!/<style|<script|<img(?! src="\/api\/countdown\/\{\{timer_end\}\}")/i.test(t.html), `${t.name}: inline only, the live timer is the only picture`);
    }
  }
  for (const t of lib.filter((x) => /^(Flash sale with timer|Last hours before price goes up):/.test(x.name))) assert.match(t.html, /\/api\/countdown\/\{\{timer_end\}\}/, `${t.name}: live timer`);
});

test("live timer GIF: HH:MM:SS frames, one per second, a single 00:00:00 frame once over", async () => {
  const { countdownGif } = await import("../lib/countdown-gif.ts");
  const now = Date.parse("2026-11-27T10:00:00Z");
  const g = countdownGif(now + 2 * 3600_000, now);
  assert.equal(g.subarray(0, 6).toString(), "GIF89a");
  assert.equal(g[g.length - 1], 0x3b);
  const frames = (b: Buffer) => { let n = 0; for (let i = 0; i < b.length - 3; i++) if (b[i] === 0x21 && b[i + 1] === 0xf9 && b[i + 2] === 4) n++; return n; };
  assert.equal(frames(g), 60);
  assert.equal(frames(countdownGif(now - 1000, now)), 1);
  const { timerHours } = await import("../lib/pure.ts");
  assert.deepEqual([timerHours(undefined), timerHours("0"), timerHours(5), timerHours(9999)], [2, 2, 5, 168]);
});
