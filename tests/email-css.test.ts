import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanCss } from "../lib/pure.ts";

test("email CSS keeps design rules and drops anything that can run code or load other files", () => {
  assert.equal(cleanCss(".btn{color:#fff;background:#4f46e5;border-radius:8px}"), ".btn{color:#fff;background:#4f46e5;border-radius:8px}");
  assert.equal(cleanCss("@import url(https://evil.test/x.css); p{color:red}").trim(), "p{color:red}");
  assert.ok(!/expression\(/i.test(cleanCss("p{width:expression(alert(1))}")));
  assert.ok(!/javascript:/i.test(cleanCss("a{background:url(javascript:alert(1))}")));
  assert.ok(!/<\/style/i.test(cleanCss("p{}</style><script>alert(1)</script>")));
  assert.match(cleanCss("td{background:url(https://cdn.test/bg.png)}"), /url\(https:\/\/cdn\.test\/bg\.png\)/);
  assert.equal(cleanCss("td{background:url(/local.png)}"), "td{background:none}");
});
