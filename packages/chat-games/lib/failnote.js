// The gateway's own notes for a failed model request ("The AI service reported a billing problem with
// the account this assistant uses..."). They're written for whoever runs the bot, not for a channel.
const NOTE = /(?:^|\s)(?:\u26a0\ufe0f?\s*)?(Couldn['\u2019]t (?:sign in|connect(?: securely)?) to the AI service\b|The AI service (?:reported a billing problem|is(?:n['\u2019]t accepting your login| having trouble| busy)|needs a short break|returned an empty reply|couldn['\u2019]t accept this request|can no longer use the session|could not recover)\b)[^]{0,400}$/u;

// where the note starts, and what kind it is; null when the text doesn't end in one
export function failNote(text) {
  const m = NOTE.exec(String(text ?? ""));
  if (!m) return null;
  const kind = /billing/.test(m[1]) ? "billing" : /busy|short break/.test(m[1]) ? "busy" : "trouble";
  return { index: String(text).slice(0, m.index).trim() ? m.index : 0, kind };
}

const PLAIN = {
  billing: "I'm out of AI credit, so I can't chat until an owner tops it up. Game commands still work, just in plain words and a bit slower.",
  busy: "My AI service is busy. Give it a minute and try me again.",
  trouble: "My AI service is having trouble. Try me again in a minute.",
};
// says it plainly, but not again and again: "" while the last one is still fresh
export class FailNotes {
  constructor({ now = () => Date.now(), every = { billing: 30 * 60_000, busy: 2 * 60_000, trouble: 2 * 60_000 } } = {}) { Object.assign(this, { now, every, last: new Map() }); }
  say(chan, kind) {
    const k = `${String(chan).toLowerCase()} ${kind}`, now = this.now();
    if (now - (this.last.get(k) ?? -Infinity) < this.every[kind]) return "";
    this.last.set(k, now);
    return PLAIN[kind];
  }
}
