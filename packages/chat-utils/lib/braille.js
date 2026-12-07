// Braille translation with liblouis (lou_translate): text to braille and braille back to text.
// Answers give Unicode braille cells, the dot numbers of each cell (what a screen reader user without
// a braille display needs) and North American ASCII braille (what you'd type in a .brf file).
import { execFile } from "node:child_process";
import fs from "node:fs";

const TABLE_DIR = "/usr/share/liblouis/tables";
const CODES = {
  ueb2: { table: "en-ueb-g2.ctb", name: "UEB contracted (grade 2)" },
  ueb1: { table: "en-ueb-g1.ctb", name: "UEB uncontracted (grade 1)" },
  ebae2: { table: "en-us-g2.ctb", name: "EBAE contracted (old US grade 2)" },
  ebae1: { table: "en-us-g1.ctb", name: "EBAE uncontracted (old US grade 1)" },
  computer: { table: "en-us-comp8.ctb", name: "8-dot computer braille" },
};
const ALIASES = { "": "ueb2", ueb: "ueb2", "grade 2": "ueb2", g2: "ueb2", contracted: "ueb2", "grade 1": "ueb1", g1: "ueb1", uncontracted: "ueb1",
  ebae: "ebae2", us2: "ebae2", us1: "ebae1", comp8: "computer", "computer braille": "computer" };
const MAX_CHARS = 400;

/** Dot numbers of a Unicode braille cell, e.g. ⠓ -> "125"; the blank cell -> "" */
export function cellDots(ch) {
  const v = ch.codePointAt(0) - 0x2800;
  if (v < 0 || v > 0xff) return null;
  return [1, 2, 3, 4, 5, 6, 7, 8].filter((d) => v & (1 << (d - 1))).join("");
}
/** "dots 6, 125, 15..." per cell; words separated by " / " */
export function dotsText(braille) {
  return braille.split(/[⠀ ]+/).filter(Boolean)
    .map((w) => [...w].map((c) => cellDots(c) ?? c).join(" ")).join(" / ");
}
const isUnicodeBraille = (s) => /[⠁-⣿]/.test(s);

export function resolveCode(code) {
  const k = String(code ?? "").trim().toLowerCase();
  const key = CODES[k] ? k : ALIASES[k];
  if (key) return { ...CODES[key], key };
  // any other liblouis table by file name, e.g. de-g2.ctb or fr-bfu-g2.ctb
  if (/^[\w-]+\.(ctb|utb|tbl)$/i.test(k) && fs.existsSync(`${TABLE_DIR}/${k}`)) return { table: k, name: k, key: k };
  return null;
}

export class Braille {
  constructor({ bin = "lou_translate", run } = {}) {
    this.run = run ?? ((args, input) => new Promise((resolve, reject) => {
      const p = execFile(bin, args, { timeout: 5000, maxBuffer: 64 * 1024 }, (err, out) => (err ? reject(err) : resolve(String(out).replace(/\n$/, ""))));
      p.stdin.end(input + "\n");
    }));
  }

  async translate({ text, direction, code } = {}) {
    const src = String(text ?? "").replace(/\s+/g, " ").trim();
    if (!src) return "Give me some text (or braille) to translate.";
    if (src.length > MAX_CHARS) return `That's too long; keep it under ${MAX_CHARS} characters.`;
    const c = resolveCode(code);
    if (!c) return `I don't know the braille code "${code}". Try ueb2 (contracted), ueb1 (uncontracted), ebae2, ebae1, computer, or a liblouis table name like de-g2.ctb.`;
    const back = direction === "from_braille" || (direction !== "to_braille" && isUnicodeBraille(src));
    try {
      if (back) {
        // Unicode braille goes through the Unicode display table; anything else is read as ASCII braille
        const tables = isUnicodeBraille(src) ? `unicode.dis,${c.table}` : c.table;
        const out = await this.run(["--backward", tables], src.replace(/ /g, isUnicodeBraille(src) ? "⠀" : " "));
        return `${c.name}, read back as print: ${out.trim()}`;
      }
      const uni = await this.run(["--forward", `unicode.dis,${c.table}`], src);
      const ascii = await this.run(["--forward", c.table], src);
      const cells = uni.replace(/⠀/g, " ").trim();
      const dots = dotsText(uni);
      const parts = [`${c.name}: ${cells}`, `ASCII braille: ${ascii.trim()}`];
      if (dots.length <= 600) parts.push(`dots: ${dots}`);
      return parts.join(". ") + ".";
    } catch (e) {
      if (e?.code === "ENOENT") return "Braille translation isn't installed on this machine (liblouis).";
      return "liblouis couldn't translate that.";
    }
  }
}
