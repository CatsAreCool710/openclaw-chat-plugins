// Making sure game text reaches the channel intact. The bot gets each game result as a quote to
// pass on, but a model sometimes rewords it anyway ("_ L _ _ _", a dropped letter, a made-up
// pattern). When its message doesn't contain the game text word for word, the game text goes back
// in, and only the bot's own sentences that are pure commentary are kept around it.

const norm = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

// Does this sentence restate game facts (and so might restate them wrongly)?
function talksFacts(sentence, gameText) {
  const s = String(sentence);
  if (/_/.test(s)) return true;                         // homemade patterns: _OTE_, _ L _ _ _
  if (/\d/.test(s)) return true;                        // counts: "5 guesses left", "4 letters"
  // single capital letters: "the L", "E is in". Not the words "I" and "A" ("I love it", "A classic").
  const letters = (s.match(/(?:^|[\s"'(])([A-Z])(?=[\s"'),.!?:;]|$)/g) ?? []).map((x) => x.trim().replace(/^["'(]/, ""));
  const asWords = (L) => L === "I" || (L === "A" && /(^|[.!?]\s+|\s)A\s+[a-z]/.test(s));
  if (letters.some((L) => !asWords(L))) return true;
  if (/\b[A-Z]{3,}\b/.test(s)) return true;             // a word in capitals: a guess or answer, maybe a made-up one
  if (/\b(the (word|answer) (was|is)|answer was|it was [a-z]+\b[.!]?$|correct answer)/i.test(s)) return true; // stating an answer
  // a word from the game text, like the guess itself ("sleep", "SLEEP") or an answer
  const words = new Set((String(gameText).match(/\b[A-Z][A-Z']{2,}\b/g) ?? []).map((w) => w.toLowerCase()));
  return (s.toLowerCase().match(/[a-z']+/g) ?? []).some((w) => words.has(w));
}

// texts: game texts handed to the bot this turn (oldest first). Returns the fixed message, or
// undefined when every game text is already in it.
// the form of a game text that's in the message: as given, or without its final full stop (the bot
// often ends its message on the game text and drops the "."), else null
function found(msg, t) {
  if (!t) return null;
  if (msg.includes(t)) return t;
  const core = t.replace(/[.!?]+$/, "");
  return core !== t && core.length >= 12 && msg.includes(core) ? core : null;
}

export function restoreGameText(message, texts) {
  const msg = norm(message);
  const missing = texts.map(norm).filter((t) => t && !found(msg, t));
  if (!missing.length) return undefined;
  // game text she did pass on stays exactly where she put it (shielded from the sentence filter)
  let rest = msg;
  const kept = [];
  for (const t of texts.map(norm)) { const f = found(rest, t); if (f) { rest = rest.replace(f, `\u0000${kept.length}\u0000`); kept.push(f); } }
  const sentences = rest.split(/(?<=[.!?\u0000])\s+/).filter(Boolean);
  const flavor = sentences.filter((s) => /\u0000\d+\u0000/.test(s) || !texts.some((t) => talksFacts(s, t)));
  const back = flavor.join(" ").replace(/\u0000(\d+)\u0000/g, (_, i) => kept[Number(i)]);
  return norm(`${missing.join(" ")} ${back}`);
}
