// Copy packages/shared.js into every package as lib/util.js (run after editing shared.js).
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..", "packages");
const src = fs.readFileSync(path.join(root, "shared.js"), "utf8");
const banner = "// GENERATED from packages/shared.js by scripts/sync-shared.mjs. Edit that file, not this one.\n";
for (const d of fs.readdirSync(root, { withFileTypes: true })) {
  if (!d.isDirectory()) continue;
  fs.mkdirSync(path.join(root, d.name, "lib"), { recursive: true });
  fs.writeFileSync(path.join(root, d.name, "lib", "util.js"), banner + src);
  console.log(`synced ${d.name}/lib/util.js`);
}
