import test from "node:test";
import assert from "node:assert/strict";
import { chatLink, readDrafts, readLaunches, starters, waPreview, whatsAppPhone } from "../lib/whatsapp.ts";

test("WhatsApp accepts Indian mobile or explicit international number, never a free-form URL", () => {
  assert.equal(whatsAppPhone("98765 43210"), "919876543210");
  assert.equal(whatsAppPhone("919876543210"), "919876543210");
  assert.equal(whatsAppPhone("+91 (98765) 43210"), "919876543210");
  assert.equal(whatsAppPhone("+1 (555) 123-4567"), "15551234567");
  for (const phone of ["123", "0123456789", "+91 1234567890", "98765-43210 ext 22", "+0123456789", "+1234567890123456", "https://wa.me/919876543210", "9000000000?text=Hi"]) {
    assert.equal(whatsAppPhone(phone), "", phone);
  }
});

test("WhatsApp preview safely substitutes Unicode and repeated names and rejects unresolved fields", () => {
  const fields = { name: "अमन", course: "Maths & GK", institute: "Institute" };
  assert.equal(waPreview("{{name}} {{ name }}", fields).message, "अमन अमन");
  for (const item of starters) assert.equal(waPreview(item.text, fields).error, "");
  assert.ok(waPreview("{{course}}", { ...fields, course: "" }).error);
  assert.ok(waPreview("{{email}}", fields).error);
  assert.ok(waPreview("   ", fields).error);
  assert.ok(waPreview("{{name}}".repeat(500), fields).error);
});

test("A wa.me link requires consent, valid phone and complete preview. It has only a text parameter", () => {
  const fields = { name: "अमन", course: "Maths & GK\n+?&#=", institute: "Institute" };
  const preview = waPreview("Hi {{name}} {{course}}", fields);
  const phone = "9876543210";
  assert.equal(chatLink(phone, preview, false), "");
  assert.equal(chatLink("", preview, true), "");
  assert.equal(chatLink(phone, waPreview("{{other}}", fields), true), "");
  const url = new URL(chatLink(phone, preview, true));
  assert.equal(url.origin, "https://wa.me");
  assert.equal(url.pathname, "/919876543210");
  assert.deepEqual([...url.searchParams.entries()], [["text", preview.message]]);
});

test("Local WhatsApp activity keeps no contact details and bounds both stored lists", () => {
  const id = "local-" + crypto.randomUUID();
  const launch = { at: Date.now(), mode: "student", template: id };
  const draft = { id, name: "Welcome", text: "Hi {{name}}" };
  const extra = { phone: "9876543210", studentId: 250, email: "a@example.test", message: "personal" };
  assert.deepEqual(readLaunches([{ ...launch, ...extra }, { ...launch, template: "a@example.test" }, null]), [launch]);
  assert.deepEqual(readDrafts([{ ...draft, ...extra }, { ...draft, text: "   " }, {}]), [draft]);
  assert.equal(readLaunches(Array(80).fill(launch)).length, 50);
  assert.equal(readDrafts(Array(30).fill(draft)).length, 20);
  assert.deepEqual(readLaunches(false), []);
  assert.deepEqual(readDrafts({}), []);
});
