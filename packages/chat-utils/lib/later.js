// "Check back in a bit": scheduled follow-ups. Someone asks the bot to look at something again
// later (stats, the weather, whether a site is back); at that time the plugin starts a real turn in
// the same conversation, with the bot's usual tools, and the reply goes to the conversation.
// Kept in a file so a gateway restart doesn't lose them; ones that were due long ago are dropped.
import fs from "node:fs";
import path from "node:path";

const low = (s) => String(s ?? "").toLowerCase();
const oneLine = (s, max) => String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export class LaterChecks {
  constructor({ file, now = () => Date.now(), maxPerPerson = 3, maxPerConversation = 10, maxMinutes = 180, staleMinutes = 15 } = {}) {
    Object.assign(this, { file, now, maxPerPerson, maxPerConversation, maxMinutes, staleMs: staleMinutes * 60_000 });
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = { next: 1, items: [] }; }
    this.state.items ??= [];
    this.state.next ??= 1;
  }
  #save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }

  add({ sessionKey, nick, isOwner = false, minutes, what }) {
    const m = Math.round(Number(minutes));
    const task = oneLine(what, 300);
    if (!sessionKey) return { ok: false, message: "I can only check back in a conversation." };
    if (!task) return { ok: false, message: "Check back on what?" };
    if (!Number.isFinite(m) || m < 1) return { ok: false, message: "Give me at least a minute." };
    if (m > this.maxMinutes) return { ok: false, message: `That's too far off; I check back within ${this.maxMinutes / 60} hours. For later than that, set a reminder.` };
    const mine = this.state.items.filter((x) => low(x.nick) === low(nick));
    if (!isOwner && mine.length >= this.maxPerPerson) return { ok: false, message: `${nick} already has ${mine.length} checks waiting; cancel one first.` };
    if (!isOwner && this.state.items.filter((x) => x.sessionKey === sessionKey).length >= this.maxPerConversation)
      return { ok: false, message: "Too many checks are waiting here already." };
    const item = { id: String(this.state.next++), sessionKey, nick: String(nick), what: task, minutes: m, at: this.now() + m * 60_000, asked: this.now() };
    this.state.items.push(item);
    this.#save();
    return { ok: true, item, message: `Okay: I'll check back in ${m} minute${m === 1 ? "" : "s"} on "${task}" (check ${item.id}).` };
  }

  // sessionKey: only the checks asked for in that conversation, so a private one is never read out in a channel
  list({ nick, all = false, sessionKey = "" } = {}) {
    const items = this.state.items.filter((x) => (all || low(x.nick) === low(nick)) && (!sessionKey || x.sessionKey === sessionKey)).sort((a, b) => a.at - b.at);
    if (!items.length) return { ok: true, message: all ? "No checks are waiting." : `${nick} has no checks waiting.` };
    const left = (x) => Math.max(1, Math.round((x.at - this.now()) / 60_000));
    return { ok: true, message: items.map((x) => `${x.id}: "${x.what}" for ${x.nick} in ${left(x)} minute${left(x) === 1 ? "" : "s"}`).join("; ") };
  }

  cancel({ id, nick, isOwner = false }) {
    const i = this.state.items.findIndex((x) => x.id === String(id).replace(/^#/, ""));
    if (i < 0) return { ok: false, message: `There's no check ${id}.` };
    if (!isOwner && low(this.state.items[i].nick) !== low(nick)) return { ok: false, message: `Check ${id} is ${this.state.items[i].nick}'s; only they or an owner can cancel it.` };
    const [x] = this.state.items.splice(i, 1);
    this.#save();
    return { ok: true, message: `Cancelled check ${x.id} ("${x.what}").` };
  }

  // Take the checks that are due. Ones missed by a long way (the gateway was down) come back as stale.
  takeDue() {
    const now = this.now(), due = [], stale = [];
    this.state.items = this.state.items.filter((x) => {
      if (x.at > now) return true;
      (now - x.at > this.staleMs ? stale : due).push(x);
      return false;
    });
    if (due.length || stale.length) this.#save();
    return { due, stale };
  }

  forgetNick(nick) {
    const before = this.state.items.length;
    this.state.items = this.state.items.filter((x) => low(x.nick) !== low(nick));
    if (before === this.state.items.length) return "";
    this.#save();
    return `${before - this.state.items.length} scheduled checks`;
  }
}

// The message that starts the follow-up turn.
export function checkPrompt(item, now = Date.now()) {
  const ago = Math.max(1, Math.round((now - item.asked) / 60_000));
  return `[scheduled check] ${ago} minute${ago === 1 ? "" : "s"} ago, ${item.nick} asked you to check back on this: "${item.what}". ` +
    `Do it now, using your tools as you normally would, and tell ${item.nick} what you found, in your own voice and briefly. ` +
    "Don't schedule another check unless they asked for repeats.";
}
