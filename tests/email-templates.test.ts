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
