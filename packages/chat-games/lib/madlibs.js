// Mad Libs for a chat room: the game holds a story with blanks, asks the room for one word at a
// time ("an adjective", "a body part"), and reveals the finished story at the end, crediting who
// gave what. The story stays hidden until then. Templates are original (the published Mad Libs
// stories are copyrighted); the bot can also bring its own template with {blanks}.
import fs from "node:fs";
import path from "node:path";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };

// {label} marks a blank. Labels are read out as the prompt ("Give me an adjective").
export const TEMPLATES = [
  { title: "The Job Interview", text: "I showed up to my job interview wearing a {adjective} {piece of clothing} and carrying a {noun}. The manager, a {adjective} person named {celebrity}, asked why I wanted to work at {place}. I said, \"Because I have always dreamed of {verb ending in -ing} for money.\" Then I {verb, past tense} on the desk and yelled \"{exclamation}!\" I start Monday. My salary is {number} {plural noun} a week." },
  { title: "My Date Last Night", text: "My date showed up {number} minutes late, smelling like {food}. He said he was a professional {occupation} and his hobbies were {verb ending in -ing} and collecting {plural noun}. Halfway through dinner, he pulled a {noun} out of his {body part} and asked if I wanted to see something {adjective}. I said \"{exclamation}\" and climbed out the bathroom window. Second date is Thursday." },
  { title: "The Camping Trip", text: "We went camping in the {adjective} woods near {place}. On the first night, a {animal} the size of a {vehicle} stole our {food} and our {noun}. My friend tried to scare it off by {verb ending in -ing} and screaming \"{exclamation}!\", but it just looked at her {body part} and laughed. We drove home {adverb}. Nature is {adjective}." },
  { title: "Breaking News", text: "This just in: a {adjective} {animal} has been elected mayor of {place}. In its first speech, the new mayor promised free {plural noun} for everyone and a ban on {verb ending in -ing}. Critics called the plan \"{adjective}\" and threw {food} at the stage. Local resident {celebrity} said, \"Honestly, it's better than the last guy.\" More at {number} o'clock." },
  { title: "Customer Service", text: "Thank you for calling {company} support. Your call is very {adjective} to us. If your {noun} is on fire, press {number}. If you would like to speak to a {occupation}, please {verb} three times and say \"{exclamation}\". Our representatives are currently busy {verb ending in -ing}. Your estimated wait time is {number} {plural noun}. Have a {adjective} day." },
  { title: "Gym Day", text: "My personal trainer, a {adjective} man named {first name}, made me do {number} squats while holding a {noun}. Then he told me to {verb} like a {animal} until my {body part} went numb. Afterwards I rewarded myself with {number} pounds of {food}. I am now {adjective} and I can see {color} sounds." },
  { title: "The Wedding", text: "The wedding was beautiful. The bride wore a {color} {piece of clothing} and the groom arrived riding a {animal}. During the vows, the best man stood up and yelled \"{exclamation}!\", then {verb, past tense} into the cake. The DJ only played songs about {plural noun}. By midnight, Grandma was {verb ending in -ing} on a table, and someone had stolen the {noun}. Ten out of ten, would attend again." },
  { title: "My Tech Support Call", text: "I called my {relative} to fix my computer. First, he told me to turn it off and on {number} times. Then he said the problem was a {adjective} {noun} stuck in the {body part} of the machine. He fixed it by {verb ending in -ing} the keyboard and shouting \"{exclamation}\". Now my screen only shows pictures of {plural noun}, and my mouse {verb, present tense, ends in s} when I touch it." },
  { title: "A Haunted House", text: "The house on {street name} has been haunted for {number} years. Every night at midnight, the ghost of a {adjective} {occupation} floats through the kitchen {verb ending in -ing} and whispering \"{exclamation}\". Some say it's looking for its lost {noun}. Others say it just wants {food}. I spent one night there and woke up with a {color} {body part}. I'm not going back." },
  { title: "The Group Chat", text: "Somebody added me to a group chat called \"{adjective} {plural noun}\". Within {number} minutes, there were {number} messages about {noun}, a video of a {animal} {verb ending in -ing}, and my {relative} asking who {celebrity} is. I typed \"{exclamation}\" and muted it forever. They have since renamed it after my {body part}." },
  { title: "Robot Uprising", text: "The robots finally rose up today. Their leader, a {adjective} toaster named {first name}, demanded {number} {plural noun} and the right to {verb} on weekends. Humanity tried to fight back with {food} and {noun}, but it was hopeless. Now we all live in {place}, and every morning we must {verb} and shout \"{exclamation}\" in honor of our {adjective} overlords." },
  { title: "A Very Bad Recipe", text: "Grandma's famous {adjective} casserole. Ingredients: {number} cups of {food}, one {noun}, a pinch of {plural noun}, and a {body part} (optional). Preheat the oven to {number} degrees. Stir {adverb} while {verb ending in -ing}. If it starts to scream, add more {food}. Serves {number}, or one {animal}. Pairs well with {liquid}." },
];

export function parseTemplate(text) {
  const blanks = [];
  const re = /\{([^{}]{1,40})\}/g;
  let m;
  while ((m = re.exec(String(text)))) blanks.push(m[1].trim());
  return blanks;
}

const article = (label) => (/^(a|an|the|some|your|my)\s/i.test(label) ? "" : /^[aeiou]/i.test(label) ? "an " : "a ");
export const askFor = (label) => `Give me ${article(label)}${label}.`;

export class MadLibs {
  constructor({ file, now = () => Date.now(), rand = (n) => Math.floor(Math.random() * n), maxMinutes = 45 } = {}) {
    Object.assign(this, { file, now, rand, maxMs: maxMinutes * 60_000 });
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = { games: {} }; }
    this.state.games ??= {};
  }
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  game(chan) {
    const g = this.state.games[low(chan)];
    if (g && this.now() - g.lastAt > this.maxMs) { delete this.state.games[low(chan)]; this.save(); return null; }
    return g ?? null;
  }
  #progress(g) { return `Blank ${g.words.length + 1} of ${g.blanks.length}: ${askFor(g.blanks[g.words.length])}`; }

  start({ chan, by, title, template }) {
    if (this.game(chan)) return { ok: false, message: `A Mad Lib is already going. ${this.#progress(this.game(chan))}` };
    let t;
    if (template) {
      template = String(template).slice(0, 2000);
      const blanks = parseTemplate(template);
      if (blanks.length < 3) return { ok: false, message: "A template needs at least 3 blanks, each written like {noun} or {body part}." };
      if (blanks.length > 25) return { ok: false, message: "That's too many blanks; keep it to 25 or fewer." };
      t = { title: String(title || "A Mad Lib").slice(0, 80), text: String(template).slice(0, 2000) };
    } else {
      const pool = title ? TEMPLATES.filter((x) => low(x.title).includes(low(title))) : TEMPLATES;
      t = (pool.length ? pool : TEMPLATES)[this.rand((pool.length ? pool : TEMPLATES).length)];
    }
    const g = { title: t.title, text: t.text, blanks: parseTemplate(t.text), words: [], by, chan, startedAt: this.now(), lastAt: this.now() };
    this.state.games[low(chan)] = g;
    this.save();
    return { ok: true, message: `Mad Lib time! I've got a story called "${g.title}" with ${g.blanks.length} blanks. Don't overthink it, just shout out words. ${this.#progress(g)}` };
  }

  // Fill the next blank. When it was the last, the finished story.
  word({ chan, nick, word }) {
    const g = this.game(chan);
    if (!g) return { ok: false, message: "No Mad Lib is going. Start one first." };
    const w = String(word ?? "").replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
    if (!w) return { ok: false, message: `I need an actual word. ${this.#progress(g)}` };
    g.words.push({ word: w, nick, blank: g.blanks[g.words.length] });
    g.lastAt = this.now();
    if (g.words.length < g.blanks.length) { this.save(); return { ok: true, message: `Got it: ${w}. ${this.#progress(g)}` }; }
    let i = 0;
    const story = g.text.replace(/\{([^{}]{1,40})\}/g, () => g.words[i++].word);
    const who = [...new Set(g.words.map((x) => x.nick))];
    delete this.state.games[low(chan)];
    this.save();
    return { ok: true, done: true, message: `Here's "${g.title}": ${story} (Words by ${who.join(", ")}.)` };
  }

  // Skip the current blank (the game fills it with "something").
  skip(chan) {
    const g = this.game(chan);
    if (!g) return { ok: false, message: "No Mad Lib is going." };
    return this.word({ chan, nick: "nobody", word: "something" });
  }
  status(chan) {
    const g = this.game(chan);
    return g ? { ok: true, message: `Mad Lib "${g.title}": ${g.words.length} of ${g.blanks.length} blanks filled. ${this.#progress(g)}` } : { ok: false, message: "No Mad Lib is going." };
  }
  stop(chan) {
    const g = this.game(chan);
    if (!g) return { ok: false, message: "No Mad Lib is going." };
    delete this.state.games[low(chan)];
    this.save();
    return { ok: true, message: `Mad Lib "${g.title}" stopped with ${g.words.length} of ${g.blanks.length} blanks filled. Game over.` };
  }
  // Does this line look like a word for the open Mad Lib? (short, not a question)
  looksLikeWord(chan, text) {
    if (!this.game(chan)) return false;
    const t = String(text ?? "").trim();
    return t.length > 0 && t.length <= 40 && !/[?]$/.test(t) && t.split(/\s+/).length <= 4 && !t.startsWith("`");
  }
  forgetNick(nick) {
    let n = 0;
    for (const g of Object.values(this.state.games)) for (const w of g.words) if (low(w.nick) === low(nick)) { w.nick = "someone"; n++; }
    if (n) this.save();
    return n ? `${n} Mad Lib words credited` : "";
  }
}
