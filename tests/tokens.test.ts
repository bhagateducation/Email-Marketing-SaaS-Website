import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

/** Text of the first `html[data-theme="dark"] { ... }` rule: the new dark variable block (the old palette remap follows it). */
function darkBlock(src: string): string {
  const start = src.indexOf('html[data-theme="dark"] {');
  assert.ok(start >= 0, "dark variable block is missing");
  const open = src.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(open + 1, i);
  }
  throw new Error("dark block is not closed");
}

test("light tokens use the navy panel palette and radii", () => {
  for (const t of ["--primary: #1b4b85", "--bg: #f4f6fb", "--card: #ffffff", "--radius-card: 14px", "--radius-ctl: 10px"]) {
    assert.ok(css.includes(t), `missing ${t}`);
  }
});

test("dark block sets the same variables with the dark palette", () => {
  const dark = darkBlock(css);
  for (const t of ["--primary: #6ea3d8", "--bg: #0b0f19", "--card: #141a28"]) {
    assert.ok(dark.includes(t), `dark block is missing ${t}`);
  }
  for (const v of ["--line", "--text", "--muted", "--primary-soft", "--ok", "--ok-soft", "--warn", "--warn-soft", "--bad", "--bad-soft", "--violet", "--violet-soft"]) {
    assert.match(dark, new RegExp(`${v}:`), `dark block does not set ${v}`);
  }
});

test("the dark variable block comes before the old palette remap fallback", () => {
  const vars = css.indexOf("--bg: #0b0f19");
  const remap = css.indexOf("--color-gray-50: #181d2d");
  assert.ok(vars > 0 && remap > vars, "new dark variables must precede the palette remap");
});

test("every Badge tone has a soft style", () => {
  for (const tone of ["blue", "green", "amber", "red", "violet", "gray"]) {
    assert.match(css, new RegExp(`\\.tone-${tone}\\s*\\{[^}]*background`), `.tone-${tone} is missing`);
  }
});
