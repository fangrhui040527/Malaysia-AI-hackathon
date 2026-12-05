// Run: node --test tests/js/profiles.test.mjs
import assert from "node:assert/strict";
import test from "node:test";

import { profileFields, sessionLine } from "../../spine_service/static/history/profiles.js";

test("spine sessions list only the flagged conditions", () => {
  const line = sessionLine({ kind: "spine", created_at: "2026-12-05T10:00:00Z",
    levels: { scoliosis: "likely", kyphosis: "low", forward_head: "possible", flat_back: "unknown" } });
  assert.equal(line, "2026-12-05 · Spine scan · scoliosis likely, forward head possible");
  assert.match(sessionLine({ kind: "spine", created_at: "2026-12-05T10:00:00Z", levels: {} }), /nothing flagged$/);
});

test("body sessions show mode and flag count", () => {
  assert.equal(sessionLine({ kind: "body", created_at: "2026-12-05T10:00:00Z", mode: "tennis", flags: 2 }),
    "2026-12-05 · Body check (tennis) · 2 flags");
  assert.match(sessionLine({ kind: "body", created_at: "2026-12-05", mode: "tennis", flags: 0 }), /no flags$/);
});

test("new-profile form values: blanks become null, numbers become numbers", () => {
  assert.deepEqual(profileFields({ name: "  Aisha ", birthYear: "2001", sex: "", height: "" }),
    { name: "Aisha", birth_year: 2001, sex: null, height_cm: null });
});
