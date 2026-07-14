import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const manifest = JSON.parse(await readFile(join(root, "manifest.json"), "utf8"));
const rulesPath = join(root, manifest.declarative_net_request.rule_resources[0].path);
const rules = JSON.parse(await readFile(rulesPath, "utf8"));

assert.equal(manifest.manifest_version, 3, "manifest_version must be 3");
assert.equal(manifest.background.service_worker, "background.js");
assert.ok(rules.length > 0, "at least one DNR rule is required");
assert.equal(new Set(rules.map((rule) => rule.id)).size, rules.length, "DNR rule IDs must be unique");

const referencedFiles = [
  manifest.background.service_worker,
  manifest.action.default_popup,
  ...Object.values(manifest.icons),
  ...manifest.content_scripts.flatMap((entry) => [...entry.css, ...entry.js]),
  ...manifest.declarative_net_request.rule_resources.map((entry) => entry.path),
  "popup.css",
  "popup.js",
];

for (const relativePath of new Set(referencedFiles)) {
  await readFile(join(root, relativePath));
}

for (const relativePath of ["background.js", "content.js", "popup.js"]) {
  const result = spawnSync(process.execPath, ["--check", join(root, relativePath)], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
}

console.log(`Validated manifest, ${rules.length} DNR rules, and referenced assets.`);
