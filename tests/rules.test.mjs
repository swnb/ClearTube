import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const rules = JSON.parse(await readFile(join(root, "rules/rules.json"), "utf8"));

test("request rules never block googlevideo.com", () => {
  const serializedRules = JSON.stringify(rules);
  assert.equal(serializedRules.includes("googlevideo.com"), false);
});

test("third-party domain rules are scoped to YouTube initiators", () => {
  const thirdPartyRules = rules.filter((rule) =>
    rule.condition.requestDomains?.some((domain) => domain !== "youtube.com"),
  );

  for (const rule of thirdPartyRules) {
    assert.deepEqual(rule.condition.initiatorDomains, ["youtube.com", "youtube-nocookie.com"]);
  }
});

test("all rules block a constrained resource type set", () => {
  for (const rule of rules) {
    assert.equal(rule.action.type, "block");
    assert.ok(rule.condition.resourceTypes.length > 0);
    assert.equal(rule.condition.resourceTypes.includes("main_frame"), false);
  }
});
