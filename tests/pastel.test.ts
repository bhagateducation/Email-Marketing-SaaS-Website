import { test } from "node:test";
import assert from "node:assert/strict";
import sanitizeHtml from "sanitize-html";
import { LAYOUTS, pastelDefaults, pastelHtml, readDesign, restyle, styleOf } from "../lib/pastel.ts";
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

test("every built-in automation email is a pastel design that fits its trigger and product", async () => {
  const { REVENUE_PACK } = await import("../lib/revenue-automations.ts"); // lib/domain.ts needs the database, so its list is checked by the build
  for (const t of REVENUE_PACK) for (const st of t.steps) if (st.type === "email") {
    assert.ok(st.html.includes("ep-design"), `${t.name}: designed`);
    for (const [, f] of st.html.matchAll(/\{\{\s*(\w+)/g)) assert.ok(MERGE_FIELDS.includes(f), `${t.name}: ${f}`);
  }
  const ts = REVENUE_PACK.find((t) => t.key === "rev-ts-recovery")!, mail = ts.steps.find((s) => s.type === "email") as { html: string };
  assert.equal(readDesign(mail.html)?.kit, "test_failed");
  assert.ok(mail.html.includes("All India Rank"), "test series tiles");
});

test("kits, sections, layout code overrides", async () => {
  const { KITS, kitForTrigger, guessKit, kitHtml, splitTitle } = await import("../lib/pastel-kits.ts");
  assert.equal(kitForTrigger("payment.cancelled", "test"), "test_failed");
  assert.equal(kitForTrigger("payment.cancelled", "digital"), "other_failed");
  assert.equal(kitForTrigger("enrollment.created", ""), "welcome");
  assert.equal(guessKit("Payment failed: seat on hold"), "course_failed");
  assert.equal(guessKit("Test series offer"), "test_offer");
  assert.deepEqual(splitTitle("Your demo of {{course|our course}}"), ["Your demo of", "{{course|our course}}"]);
  for (const k of Object.keys(KITS)) assert.ok(kitHtml(k).includes("#unsubscribe"), `${k} keeps the unsubscribe link`);
  const d = pastelDefaults();
  assert.ok(!pastelHtml({ ...d, hide: ["tiles"] }).includes("Live + Recorded"), "tiles hidden");
  assert.ok(!pastelHtml({ ...d, hide: ["price"] }).includes("₹1099"), "price box hidden");
  assert.ok(pastelHtml({ ...d, coupon: true }).includes("{{offer_code}}") && pastelHtml({ ...d, timer: true }).includes("/api/countdown/{{timer_end}}"));
  assert.ok(pastelHtml({ ...d, layout: 3 }, { layouts: { "3": "<p>[[heading]] [[price]]</p>" }, css: ".x{color:red}" }).includes("₹699/-</p>"), "layout code override");
  assert.ok(pastelHtml({ ...d, logo: "brand" }).includes('src="/brand-logo.png"'), "business logo placeholder");
  assert.ok(pastelHtml({ ...d, ctaLink: "{{exam_link}}" }).includes('href="{{exam_link}}"'), "own button link");
});

test("header, phone-safe stacking and style changes", () => {
  const d = { ...pastelDefaults({ logo: "/l.png" }), brand: "Army Study", tagline: "India's Premier Defence Coaching" };
  const html = pastelHtml(d);
  assert.ok(html.includes("India&#39;s Premier") || html.includes("India's Premier"), "tagline under the name");
  assert.ok(/<img src="\/l.png"[^>]*><\/td><td[^>]*><div[^>]*>Army Study<\/div>/.test(html), "name on the logo's right");
  assert.ok(!html.includes("● Army Study") && !/F43F5E[^<]*<\/span><span[^>]*>Army Study/.test(html), "badge does not repeat the name");
  assert.ok((html.match(/class="ep-fl"/g) ?? []).length >= d.tiles.length, "tiles stack on a phone without a media query");
  const s = pastelHtml({ ...d, look: { heading: { color: "#112233", align: "left", size: 30 }, tileBg: "#FFEEDD", cols: 3, pad: 16, button: "#00AA00", accent: "#FF0000" } });
  assert.ok(s.includes("color:#112233") && s.includes("text-align:left") && s.includes("font-size:30px"));
  assert.ok(s.includes("#FFEEDD") && s.includes('bgcolor="#00AA00"') && s.includes("color:#FF0000") && s.includes("padding:16px 16px 12px 16px"));
  assert.ok(!pastelHtml({ ...d, look: { tileBg: "red;background:url(x)" } }).includes("url(x)"), "only real colours pass");
});

test("one email's style copies onto another email, keeping its words", () => {
  const tiles = [{ icon: "video", color: "blue", title: "Daily Live Classes", sub: "Zero से Live" }];
  const styled = pastelHtml({ ...pastelDefaults({ name: "Army Study" }), heading: "First", tiles, look: { button: "#17c200", cols: 1 }, headAlign: "center", tagline: "India's Premier" });
  const other = pastelHtml({ ...pastelDefaults({ name: "Army Study" }), heading: "Second reminder" });
  const out = readDesign(restyle(other, styleOf(readDesign(styled)!)))!;
  assert.equal(out.heading, "Second reminder");
  assert.deepEqual(out.look, { button: "#17c200", cols: 1 });
  assert.equal(out.headAlign, "center"); assert.equal(out.tagline, "India's Premier");
  assert.deepEqual(out.tiles, tiles);
  assert.equal(restyle("<p>plain</p>", styleOf(out)), "<p>plain</p>");
});
