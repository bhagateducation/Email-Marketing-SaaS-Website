import { test } from "node:test";
import assert from "node:assert/strict";
import sanitizeHtml from "sanitize-html";
import { LAYOUTS, pastelDefaults, pastelHtml, readDesign } from "../lib/pastel.ts";
import { MERGE_FIELDS } from "../lib/email-templates.ts";
import { cleanCss } from "../lib/pure.ts";

// Same rules as cleanHtml in lib/mail.ts (which cannot load here: it opens the database), enough to prove the design survives saving.
const clean = (html: string) => {
  const styles: string[] = [];
  const rest = html.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, (_m, css: string) => { styles.push(cleanCss(css)); return ""; });
  return `<style>${styles.join("")}</style>` + sanitizeHtml(rest, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, "img", "h1", "span"], allowedAttributes: { "*": ["style", "align", "valign", "class", "width", "height", "bgcolor", "role", "title"], a: ["href", "target"], img: ["src", "alt", "border"], table: ["cellpadding", "cellspacing", "border"] },
    allowedSchemes: ["http", "https", "mailto", "tel"],
  });
};

test("every layout builds, keeps its short codes, and opens again in the designer after saving", () => {
  const d = { ...pastelDefaults({ name: "Army Study", phone: "9588070365", logo: "/uploads/1/logo.png" }), h1Grad: `नहीं <b>हो</b> "पाया"` };
  for (let layout = 1; layout <= LAYOUTS.length; layout++) {
    const saved = clean(pastelHtml({ ...d, layout }));
    assert.deepEqual(readDesign(saved), { ...d, layout }, `layout ${layout} round-trips`);
    assert.ok(saved.includes("{{purchase_link}}") && saved.includes("{{first_name|दोस्त}}"), `layout ${layout} keeps short codes`);
    assert.ok(saved.includes('href="#unsubscribe"'), `layout ${layout} has the unsubscribe link`);
    assert.ok(!saved.includes("<b>हो</b>"), "typed text is escaped");
    for (const [, f] of saved.matchAll(/\{\{\s*(\w+)/g)) assert.ok(MERGE_FIELDS.includes(f), `${f} is a field the send step fills`);
  }
});

test("tiles and helplines follow the lists", () => {
  const d = pastelDefaults();
  const html = pastelHtml({ ...d, tiles: [...d.tiles, { icon: "trophy", color: "amber", title: "Rank Booster", sub: "Top 100" }], phones: ["9000000001", "+91 90000 00002"] });
  assert.ok(html.includes("Rank Booster") && html.includes("tile-trophy.png"));
  assert.ok(html.includes('href="tel:+919000000001"') && html.includes('href="tel:+919000000002"'));
  assert.ok(!pastelHtml({ ...d, ctaSecondary: "" }).includes("{{purchase_link}}\" target=\"_blank\" class=\"ep-btn\" style=\"display:block; padding:11px"), "no empty second button");
  assert.equal(readDesign("<p>plain email</p>"), null);
  const full = pastelHtml({ ...d, appLink: "https://armystudy.in" });
  assert.ok(full.includes("Payment Failed") && full.includes("tile-x.png"), "red alert badge with its icon");
  assert.ok(full.includes("play.png") && !pastelHtml({ ...d, appLink: "https://armystudy.in", playIcon: false }).includes("play.png"), "Google Play icon can be switched off");
  assert.ok(full.includes("pay-upi.png") && full.includes("pay-qr.png"), "payment note parts get icons");
  assert.ok(!pastelHtml({ ...d, alert: "" }).includes("Payment Failed"), "an empty badge is left out");
  assert.ok(!pastelHtml({ ...d, appLink: "" }).includes("App खोलें"), "a second button without a link is left out");
  const w = pastelHtml({ ...d, appLink: "https://armystudy.in/app" });
  assert.ok(w.includes('href="{{purchase_link|https://armystudy.in/app}}"'), "Pay falls back to the second link when a student has no payment link");
});
