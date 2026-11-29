import { test } from "node:test";
import assert from "node:assert/strict";
import { publicPathname } from "../lib/paths.ts";

test("workspace navigation compares the same public path during SSR and hydration", () => {
  for (const path of ["/school", "/school/emails", "/school/integrations/email"]) {
    assert.equal(publicPathname(`/w${path}`), publicPathname(path));
  }
  for (const path of ["/", "/login", "/pricing", "/cmsone", "/welcome", "/w"]) {
    assert.equal(publicPathname(path), path);
  }
});
