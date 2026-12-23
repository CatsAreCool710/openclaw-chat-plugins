// Game results told in the bot's own words. Most results don't need passing on word for word: what
// has to be right is who, how much, and what to type next. mustOf() picks those out of the game
// text; toldRight() checks a reply against them. A reply that fails gets the game text put back in
// (restore.js), so a loose telling can never change a result.

const low = (s) => String(s ?? "").toLowerCase();
const NUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const STOP = new Set(("the and that this with from for but not are was were has have had its it's their they them there then than " +
  "your you him her his she one two into onto off out over all just now what when who how got get gets been being some any").split(" "));
const TENS = { thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 };
// numbers written as words: "forty tabs" may come back as "40 tabs"
const worded = (s) => (low(s).match(/[a-z]+/g) ?? []).flatMap((w) => (NUM.includes(w) ? [String(NUM.indexOf(w))] : Object.hasOwn(TENS, w) ? [String(TENS[w])] : []));
const numbers = (s) => (String(s).match(/\d+(?:[.,]\d+)*/g) ?? []).map((x) => String(Number(x.replace(/,(?=\d{3}\b)/g, "").replace(/,/g, "."))));
// content words, cut to four letters so "blasts" and "blasted" count as the same
const stems = (s) => new Set((low(s).match(/\p{L}{3,}/gu) ?? []).filter((w) => !STOP.has(w)).map((w) => w.slice(0, 4)));
const KG = /\(\s*[\d.,]+ kg\)/g;
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hasName = (said, n) => new RegExp(`(?<![\\p{L}\\p{N}_])${esc(low(n))}(?:cat|kitty|dog|pup)?(?![\\p{L}\\p{N}_])`, "u").test(said); // (someone turned into a cat may be "samcat")

// names: nicks that may turn up in the text; extra: anything else that has to be said (a title)
// bit: it's all a joke, with no result in it, so how it goes is hers: only extra, commands and other people's names have to be said
// self: the bot's own nick ("I" says it too). you: who it's answering ("you" says it too)
export function mustOf(text, { names = [], extra = [], prefix = "`", bit = false, nicknames = {}, self = "", you = "" } = {}) {
  const called = Object.fromEntries(Object.entries(nicknames ?? {}).map(([k, v]) => [low(k), [v].flat().map(low)]));
  const t = String(text ?? ""), l = low(t);
  return {
    names: [...new Set(names.filter((n) => n && hasName(l, n)).map(low))],
    called, // what people also go by: { samuel: ["sam"] }
    numbers: [...new Set(numbers(t.replace(KG, "")))],
    self: low(self), you: low(you),
    also: [...numbers(t), ...worded(t)], // right if said, fine if not (the same weight in kilos)
    commands: [...new Set((t.match(new RegExp(`(?<![\\w])${esc(prefix)}[a-z][a-z0-9]*`, "gi")) ?? []).map(low))],
    extra: extra.map((x) => low(x)).filter(Boolean),
    stems: stems(t),
    ...(bit ? { bit: true } : {}),
    // how it came out: a miss mustn't be told as a hit, or the other way round
    miss: /\b(?:miss(?:es|ed)?|nothing|empty|gets? away|got away|swims off|still (?:here|there|after|eyeing)|too soon|snaps?|slack|refuses|can't|won't)\b/i.test(t),
  };
}

const HIT = /\b(?:got (?:it|him|her|one)|nail(?:s|ed) it|lands? (?:it|a|an|the)|direct hit|jackpot|wins?|won|winner|bullseye|success)\b/i;

// "" when the reply tells it right, otherwise what's wrong with it (for the log)
export function toldWrong(reply, must, { share = 0.25 } = {}) {
  const said = low(reply);
  if (!said.trim() || !must) return "empty";
  const isSaid = (n) => (n === must.self && (must.bit || /\b(?:i|i'm|i'll|i've|i'd|me|my|mine|myself)\b/.test(said.replace(/\u2019/g, "'")))) ||
    (n === must.you && (must.bit || (must.names.filter((x) => x !== must.self).length === 1 && /\b(?:you|your|yours|you're|yourself)\b/.test(said.replace(/\u2019/g, "'")))));
  for (const n of must.names) if (!isSaid(n) && ![n, ...(must.called?.[n] ?? [])].some((x) => hasName(said, x))) return `left out ${n}`;
  for (const c of must.commands) if (!said.includes(c)) return `left out ${c}`;
  for (const x of must.extra) if (!said.includes(x)) return `left out "${x}"`;
  const got = new Set(numbers(said));
  if (!must.bit) for (const n of must.numbers) {
    const word = NUM[Number(n)];
    if (!got.has(n) && !(word && new RegExp(`\\b${word}\\b`).test(said)) && !(n === "1" && /\b(?:an?|first|once|single)\b/.test(said))) return `left out ${n}`;
  }
  // ("1 miss", "0 matching" are just a way of saying one and none)
  if (!must.bit) for (const n of got) if (n !== "0" && n !== "1" && !must.numbers.includes(n) && !must.also?.includes(n) && !must.names.some((x) => x.includes(n))) return `made up ${n}`;
  if (must.bit) return ""; // (how a joke goes is hers)
  if (must.miss && HIT.test(said) && !/\b(?:miss|nothing|empty|away|still|no|not|n't|snap|slack|nope|nobody)\w*/i.test(said)) return "told a miss as a hit";
  const mine = stems(said);
  const shared = [...must.stems].filter((w) => mine.has(w)).length;
  if (must.stems.size && shared < Math.min(must.stems.size, Math.max(must.stems.size > 8 ? 2 : 1, Math.ceil(must.stems.size * share)))) return "said something else";
  return "";
}
