// Keeps games that are going on across a restart: a Map of them (with any Maps and Sets inside) in a
// file of its own, written only when something changed.
import fs from "node:fs";
import path from "node:path";

const pack = (v) => JSON.stringify(v, (k, x) => (x instanceof Map ? { $map: [...x] } : x instanceof Set ? { $set: [...x] } : x));
const unpack = (s) => JSON.parse(s, (k, x) => (Array.isArray(x?.$map) ? new Map(x.$map) : Array.isArray(x?.$set) ? new Set(x.$set) : x));

export function keepLive(file) {
  let last = "";
  return {
    load() { try { const m = unpack(fs.readFileSync(file, "utf8")); last = pack(m); return m instanceof Map ? m : new Map(); } catch { return new Map(); } },
    save(map) {
      const s = pack(map);
      if (!file || s === last) return;
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      fs.writeFileSync(`${file}.tmp`, s, { mode: 0o600 });
      fs.renameSync(`${file}.tmp`, file);
      last = s;
    },
  };
}
