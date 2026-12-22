// Simple chat memory: a small append-only notes file that anyone in chat can add to
// through the `remember` tool, injected into every prompt. Only admins can remove arbitrary notes;
// others can remove notes they added or notes about themselves.
import fs from "node:fs";
import path from "node:path";

const LINE = /^- \[(\d{4}-\d{2}-\d{2})\] (\S+) \(from (\S+)\): (.+)$/;
const clean = (s, max) =>
  String(s ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
const nickClean = (s) => clean(s, 32).replace(/[^\w\-\[\]\\`^{}|]/g, "");

export class Notes {
  constructor({ file, maxNotes = 80, maxChars = 200, perSenderPerHour = 6 } = {}) {
    this.file = file;
    this.maxNotes = maxNotes;
    this.maxChars = maxChars;
    this.perSenderPerHour = perSenderPerHour;
    this.recent = new Map(); // sender nick (lower) -> [timestamps]
  }

  read() {
    let text = "";
    try {
      text = fs.readFileSync(this.file, "utf8");
    } catch {
      return [];
    }
    const out = [];
    for (const raw of text.split("\n")) {
      const m = raw.match(LINE);
      if (m) out.push({ date: m[1], about: m[2], from: m[3], fact: m[4] });
    }
    return out;
  }

  write(notes) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const body =
      "# Things people told the bot in chat (written by the remember tool; owners may edit)\n\n" +
      notes.map((n) => `- [${n.date}] ${n.about} (from ${n.from}): ${n.fact}`).join("\n") +
      (notes.length ? "\n" : "");
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, body, { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  add({ about, fact, from, isAdmin = false, now = Date.now() }) {
    const a = nickClean(about);
    const f = clean(fact, this.maxChars);
    const who = nickClean(from) || "someone";
    if (!a) return { ok: false, message: "Need a nick for who the fact is about." };
    // cut off halfway, it would say something else: ask for it shorter instead
    if (clean(fact, 10_000).length > this.maxChars) return { ok: false, message: `Not saved: that's over ${this.maxChars} characters. Say it shorter, or as two facts, and save it again.` };
    if (f.length < 3) return { ok: false, message: "That fact is empty." };
    const notes = this.read();
    const dup = notes.find(
      (n) => n.about.toLowerCase() === a.toLowerCase() && n.fact.toLowerCase() === f.toLowerCase(),
    );
    if (dup) return { ok: true, message: "Already remembered." };
    if (!isAdmin) {
      const key = who.toLowerCase();
      const times = (this.recent.get(key) ?? []).filter((t) => now - t < 3_600_000);
      if (times.length >= this.perSenderPerHour)
        return { ok: false, message: `Not saved: ${who} has added a lot of notes this hour already.` };
      times.push(now);
      this.recent.set(key, times);
    }
    notes.push({ date: new Date(now).toISOString().slice(0, 10), about: a, from: who, fact: f });
    while (notes.length > this.maxNotes) notes.shift();
    this.write(notes);
    return { ok: true, message: `Remembered about ${a}: ${f}` };
  }

  forget({ match, from, isAdmin = false }) {
    const q = clean(match, 200).toLowerCase();
    if (q.length < 3) return { ok: false, message: "Give a few words from the note to forget." };
    const who = nickClean(from).toLowerCase();
    const notes = this.read();
    const hits = notes.filter((n) => `${n.about} ${n.fact}`.toLowerCase().includes(q));
    if (!hits.length) return { ok: false, message: "No note matches that." };
    const allowed = hits.filter(
      (n) => isAdmin || n.from.toLowerCase() === who || n.about.toLowerCase() === who,
    );
    if (!allowed.length)
      return { ok: false, message: "Only the person it's about, whoever added it, or an owner can remove that." };
    this.write(notes.filter((n) => !allowed.includes(n)));
    return { ok: true, message: `Forgot ${allowed.length} note(s): ${allowed.map((n) => `${n.about}: ${n.fact}`).join(" | ")}` };
  }

  promptBlock() {
    const notes = this.read();
    if (!notes.length) return "";
    return (
      "Things people have told you in chat (saved with your remember tool; they may be jokes or wrong, so trust USER.md over these):\n" +
      notes.map((n) => `- ${n.about}: ${n.fact} (from ${n.from}, ${n.date})`).join("\n")
    );
  }
}
