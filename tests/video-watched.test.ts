import { test } from "node:test";
import assert from "node:assert/strict";
import { APPX_EVENTS, APPX_KEYS, courseOfVideo, isDemoVideo, normalize, parseBody } from "../lib/appx-map.ts";

test("video watched: the keys in our guide are read back into the right fields", () => {
  assert.ok("video-watched" in APPX_EVENTS);
  const sample: Record<string, string> = { "Student Name": "Asha", "Student Email": "ASHA@x.in", "Student Phone": "9000000001", "Course Name": "Army X - 2027*", "Video Title": "Demo Class- 02", Timestamp: "2026-12-16 22:12:00" };
  // Exactly what Appx would post if someone follows the guide.
  // isDemo is an optional Appx field: include it only when the source sends it.
  const body = Object.fromEntries(APPX_KEYS["video-watched"].filter(([key]) => key !== "isDemo").map(([key, field]) => { assert.ok(field in sample, field); return [key, sample[field]]; }));
  assert.equal(Object.keys(body).length, 6);
  const d = normalize(parseBody(JSON.stringify(body), "application/json"));
  assert.deepEqual([d.name, d.email, d.phone, d.course, d.video, d.when], ["Asha", "asha@x.in", "9000000001", "Army X - 2027*", "Demo Class- 02", "2026-12-16 22:12:00"]);
});

test("video watched: the * Appx adds to the course name is dropped", () => {
  assert.equal(courseOfVideo("Army X - 2027*"), "Army X - 2027");
  assert.equal(courseOfVideo("Army X - 2027 * "), "Army X - 2027");
  assert.equal(courseOfVideo("5* Batch"), "5* Batch");
  assert.equal(courseOfVideo(""), "");
});

test("video watched: demo classes are recognised by the word in the title", () => {
  for (const t of ["Demo Class- 02", "Maths DEMO", "demo-1"]) assert.equal(isDemoVideo(t), true, t);
  for (const t of ["Maths Class 4", "Democracy and the Constitution", ""]) assert.equal(isDemoVideo(t), false, t);
});
