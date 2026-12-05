import assert from "node:assert/strict";
import test from "node:test";
import { addExplanation } from "../../spine_service/static/scan/explanation.js";

function element() {
  return {
    children: [],
    append(...nodes) { this.children.push(...nodes); },
    setAttribute(key, value) { this[key] = value; },
    addEventListener(name, handler) { this[name] = handler; },
  };
}

const neck = { id: "neck", status: "watch", angles: { forward_deg: 18.2 } };
const good = { ok: true, issues: [] };

test("a card shares the pending explanation, then reuses the answer until a new scan", async (t) => {
  t.mock.method(globalThis, "fetch", async (_path, options) => {
    assert.deepEqual(JSON.parse(options.body), {
      region: "neck", status: "watch", angles: neck.angles, quality_ok: true, incomplete_scan: false,
    });
    return { ok: true, json: async () => ({ explanation: "Your head leaned forward in the side view." }) };
  });
  globalThis.document = { createElement: element };
  t.after(() => { delete globalThis.document; });
  const card = element();
  addExplanation(card, neck, good);
  const [toggle, panel] = card.children;
  const first = toggle.click();
  await toggle.click();
  await toggle.click();
  await first;
  assert.equal(panel.hidden, false);
  assert.match(panel.textContent, /side view/);
  assert.equal(fetch.mock.callCount(), 1);
  const next = element();
  addExplanation(next, neck, good);
  await next.children[0].click();
  assert.equal(fetch.mock.callCount(), 2);
});

test("missing measurements and typical regions do not offer a model request", () => {
  for (const [region, quality] of [[neck, { ok: false }], [{ ...neck, status: "unknown" }, good],
    [{ ...neck, status: "normal" }, good], [{ ...neck, angles: {} }, good]]) {
    const card = element();
    addExplanation(card, region, quality);
    assert.deepEqual(card.children, []);
  }
});

test("the explanation remains readable when the server cannot be reached", async (t) => {
  globalThis.document = { createElement: element };
  t.after(() => { delete globalThis.document; });
  t.mock.method(globalThis, "fetch", async () => { throw new Error("offline"); });
  const card = element();
  addExplanation(card, neck, good);
  await card.children[0].click();
  assert.match(card.children[1].textContent, /measurement on this card/);
});
