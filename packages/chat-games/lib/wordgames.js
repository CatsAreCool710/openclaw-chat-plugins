// Word games, one game per channel: hangman, a Wordle-style five-letter game, and
// unscramble. All feedback is plain words that read well with a screen reader.
import fs from "node:fs";
import path from "node:path";
import { randomInt } from "node:crypto";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };

export const FIVE = `about above actor acute adapt admit adopt adult after again agent agree ahead alarm album alert alien align alive allow alone along alter amber amuse angel anger angle angry ankle apple apply apron arena argue arise armor aroma arrow aside asset audio audit avoid awake award aware bacon badge bagel baker basic basin batch beach beard beast begin being belly bench berry bike birth black blade blame blank blast blaze bleak blend bless blind blink block bloom blues bluff blunt blush board boast bonus boost booth bored bound brain brake brand brave bread break brick bride brief bring brisk broad broom brown brush buddy build bunch burst cabin cable camel candy canoe cargo carry carve catch cause cedar chain chair chalk champ chaos charm chart chase cheap check cheek cheer chess chest chick chief child chill chirp choir chunk cider civic claim clamp clash class clean clear clerk click cliff climb cling clock close cloth cloud clown coach coast cocoa comet comic coral couch cough count court cover crack craft crane crash crawl crazy cream creek crisp crowd crown crumb crust curve cycle daily dairy daisy dance dealt debug decay delay dense depth diary dinner digit diner disco dizzy dodge dough dozen draft drain drama dream dress drift drink drive dwarf eager eagle early earth easel eight elbow elder email empty enjoy enter equal error essay event every exact exist extra fable faint fairy faith false fancy feast fence ferry fetch fever fiber field fiery fifty final flame flash fleet flock flood floor flour fluff fluid flute focus foggy force forge forty frame fresh front frost fruit fudge fully funny fuzzy ghost giant glade glass glide globe gloom glove glyph goose grace grade grain grand grape graph grass gravy great green greet grill grind groan group grove growl guard guess guest guide habit happy harsh haste hatch haunt heart heavy hedge hello hippo hobby honey horse hotel hound house hover humor hurry husky icing ideal image inbox index inner input irony ivory jelly jewel joint jolly juice jumbo kayak kebab knack knife knock koala label laser latch later laugh layer learn lemon level light lilac linen lingo llama lodge logic loose lucky lunar lunch magic major mango maple march match mayor medal melon mercy merry metal meter midst minor mirth model moist money month moose motor mouse mouth movie muddy music nacho nerdy nerve never night ninja noble noise north novel nurse nylon oasis ocean offer olive onion opera orbit order otter outer owner oxide paint panda panel panic paper party pasta patch peach pearl pedal penny perch piano picky piece pilot pinch pixel pizza place plaid plain plane plant plate plaza plump poem point polar porch power press price pride prime print prize proof proud prune pulse punch pupil puppy purse quack queen query quest quick quiet quilt quirk quota quote radar radio rainy raise rally ranch range rapid raven reach react ready realm rebel relax relay reply rhyme ridge rifle right risky rival river roast robin robot rocky rogue round route royal ruler rumor rusty salad salsa sauce scale scarf scene scent scone scoop scout scrap scrub sense serve seven shade shake shape share shark sharp sheep sheet shelf shell shift shine shiny shirt shock shore short shout shrub sight silly since siren sixth skate skill skirt skunk sleep slice slide slope smart smell smile smoke snack snail snake sneak snore solar solid sonic sound south space spare spark speak speed spell spend spice spicy spike spine spoon sport spray squad squid stack staff stage stair stamp stand stare start steam steel steep stick still sting stock stone stool storm story stove straw strip study stuff style sugar sunny super surge swamp swarm sweet swift swing sword syrup table taste teach teeth tempo thank theme thick thing think thorn three throw thumb tiger tight timer tired toast today token topic torch total touch tough towel tower toxic trace track trade trail train treat trend trial tribe trick troll truck truly trunk trust truth tulip tumor tuner twist ultra uncle under unity upper upset urban usage usual valid value vapor vault venue verse video vigor vinyl viola viral virus visit vital vivid vocal voice waffle wagon waist watch water waves weary weird whale wheat wheel whisk white whole widow width witch woken woman world worry worth wound wrist yacht yearn yeast yield young youth zebra zesty`.split(/\s+/).filter((w) => w.length === 5);

export const WORDS = `accessible adventure airplane alphabet anchovy antenna applause aquarium astronaut avalanche backpack balloon banana bandwidth barbecue basketball battery beehive bicycle birthday blanket blizzard blueberry bookshelf boomerang bracelet braille broccoli bubblegum butterfly cactus calendar campfire candle cappuccino caramel cardboard carnival caterpillar cathedral champion chandelier chatroom chimney chocolate cinnamon clipboard compass computer cookie crocodile crossword cucumber cupcake daydream dinosaur dolphin doorbell dragonfly dumpling earphones elephant elevator envelope espresso firework flamingo flashlight football fortune fountain gadget galaxy giraffe glacier gondola grapefruit guitar hairbrush hamburger hammock handshake harmonica headphones hedgehog helicopter highlight horizon hurricane iceberg igloo jellyfish jigsaw journey jukebox kangaroo keyboard ketchup kingdom kitchen ladybug lantern laptop lemonade library lighthouse lollipop lunchbox magazine magnet mailbox marmalade marshmallow meadow microphone midnight milkshake mosquito motorcycle mountain mushroom necklace nickname notebook octopus omelette orchestra origami ostrich pancake parachute password peacock pebble penguin pepperoni pineapple pinwheel pirate platypus playlist podcast popcorn porcupine postcard pretzel pumpkin puzzle pyramid quicksand raccoon rainbow raspberry reindeer robot rocket sandcastle sandwich satellite saxophone scarecrow screenshot seahorse shortcut skateboard snowflake snowman sparkle spaghetti speaker squirrel starfish strawberry submarine sunflower sunshine sushi sweater syllable telescope thunder toaster toothbrush tornado tortoise trampoline treasure trombone trumpet tumbleweed turtle typewriter umbrella unicorn vacation vampire velvet violin volcano waffle walrus waterfall watermelon whisper wildcat windmill wizard woodpecker xylophone yogurt zeppelin zucchini`.split(/\s+/).filter((w) => /^[a-z]{5,12}$/.test(w));

function scramble(w, rand) {
  for (let tries = 0; tries < 20; tries++) {
    const a = w.split("");
    for (let i = a.length - 1; i > 0; i--) { const j = rand(0, i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    if (a.join("") !== w) return a.join("");
  }
  return w.split("").reverse().join("");
}

// Wordle feedback in words: "C right spot, R wrong spot, A no, ..."
export function wordleFeedback(guess, answer) {
  const res = Array(5).fill("no");
  const left = {};
  for (let i = 0; i < 5; i++) {
    if (guess[i] === answer[i]) res[i] = "right spot";
    else left[answer[i]] = (left[answer[i]] ?? 0) + 1;
  }
  for (let i = 0; i < 5; i++) {
    if (res[i] !== "right spot" && left[guess[i]] > 0) { res[i] = "wrong spot"; left[guess[i]]--; }
  }
  return res;
}

const U = (c) => String(c).toUpperCase();
const COUNT = ["no", "one", "two", "three", "four"];
const left = (n) => `${n} guess${n === 1 ? "" : "es"} left`;
// The words accessible Wordle versions announce, and VoiceOver players already know.
const STATE = { "right spot": "correct", "wrong spot": "present", no: "absent" };

export const WORDLE_TERMS = "Each letter comes back as correct (right spot), present (in the word, wrong spot) or absent (not in the word).";

// One guess, letter by letter in the order typed: "MAKER: M present, A present, K absent, E absent, R absent."
// A repeated letter that's absent while another copy counts says so: "P absent (only one P)".
export function describeGuess(guess, fb) {
  const parts = guess.split("").map((c, i) => {
    let s = `${U(c)} ${STATE[fb[i]]}`;
    if (fb[i] === "no") {
      const kept = guess.split("").filter((x, j) => x === c && fb[j] !== "no").length;
      if (kept) s += ` (only ${COUNT[kept] ?? kept} ${U(c)}${kept > 1 ? "s" : ""})`;
    }
    return s;
  });
  return `${U(guess)}: ${parts.join(", ")}`;
}

// Counts for a recap line: "2 present", "1 correct, 1 present", "none".
export function guessCounts(guess, answer) {
  const fb = wordleFeedback(guess, answer);
  const c = fb.filter((x) => x === "right spot").length, p = fb.filter((x) => x === "wrong spot").length;
  return [c ? `${c} correct` : "", p ? `${p} present` : ""].filter(Boolean).join(", ") || "none";
}

// The letter tracker after all the guesses so far: every letter sorted into correct, present
// and absent (a letter only ever moves up), plus the pattern once any letter is in place.
export function wordleKnown(guesses, answer) {
  const pattern = Array(5).fill(null);
  const correct = new Set(), present = new Set(), absent = new Set();
  for (const { word } of guesses) {
    const fb = wordleFeedback(word, answer);
    for (let i = 0; i < 5; i++) {
      if (fb[i] === "right spot") { pattern[i] = word[i]; correct.add(word[i]); }
      else if (fb[i] === "wrong spot") present.add(word[i]);
      else if (!word.split("").some((x, j) => x === word[i] && fb[j] !== "no")) absent.add(word[i]);
    }
  }
  for (const c of correct) present.delete(c);
  for (const c of [...correct, ...present]) absent.delete(c);
  const show = (s) => (s.size ? [...s].map(U).sort().join(", ") : "none");
  return `Letters so far: correct ${show(correct)}; present ${show(present)}; absent ${show(absent)}.` +
    (pattern.some(Boolean) ? ` Pattern: ${pattern.map((c) => (c ? U(c) : "blank")).join(" ")}.` : "");
}

// A plain-text recap instead of an emoji grid: "1. HAPPY, 2 present; 2. PARTY, 1 correct, 1 present; 3. PLAZA."
export function wordleRecap(guesses, answer) {
  return guesses.map((g, i) => `${i + 1}. ${U(g.word)}${g.word === answer ? "" : `, ${guessCounts(g.word, answer)}`}`).join("; ");
}

// IRC color tiles for sighted players: each letter on a colored background, no spaces, so a screen
// reader (which skips color codes) still reads the plain word. Sent by the helper nick, whose
// connection keeps color codes (OpenClaw's own IRC connection strips them).
const TILE = { "right spot": "00,03", "wrong spot": "01,08", no: "00,14" }; // white on green, black on yellow, white on grey
export function ircTiles(guess, answer) {
  const fb = wordleFeedback(guess, answer);
  return guess.split("").map((c, i) => `\u0003${TILE[fb[i]]}${U(c)}`).join("") + "\u000F";
}

// The same row as emoji squares, for clients that strip IRC colors (gamja, many web clients).
// Sent privately to people who asked for it, never to the channel: screen readers read every square.
const SQUARE = { "right spot": "\u{1F7E9}", "wrong spot": "\u{1F7E8}", no: "⬛" };
export function emojiRow(guess, answer) {
  return `${wordleFeedback(guess, answer).map((s) => SQUARE[s]).join("")} ${U(guess)}`;
}

export class WordGames {
  constructor({ file, now = () => Date.now(), rand = randomInt, maxMinutes = 30 } = {}) {
    this.file = file;
    this.now = now;
    this.rand = rand;
    this.maxMs = maxMinutes * 60_000;
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = { games: {}, wins: {} }; }
    this.state.games ??= {};
    this.state.wins ??= {};
  }
  save() { this.#save(); }
  #save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  game(chan) {
    const g = this.state.games[low(chan)];
    if (g && this.now() - g.lastAt > this.maxMs) {
      delete this.state.games[low(chan)];
      this.#save();
      try { this.onExpire?.(chan, g); } catch { /* optional */ }
      return null;
    }
    return g ?? null;
  }
  #hangmanView(g) {
    return g.word.split("").map((c) => (g.found.includes(c) ? c.toUpperCase() : "blank")).join(" ");
  }
  #status(g) {
    if (g.kind === "hangman")
      return `Hangman: ${this.#hangmanView(g)} (${g.word.length} letters). Misses left: ${g.lives}. Wrong letters: ${g.wrong.map((c) => c.toUpperCase()).join(", ") || "none"}.${g.wrongWords?.length ? ` Wrong words: ${g.wrongWords.map((w) => w.toUpperCase()).join(", ")}.` : ""}`;
    if (g.kind === "wordle")
      return `Wordle: guess the 5-letter word, ${left(6 - g.guesses.length)}.` +
        (g.guesses.length ? ` Last: ${describeGuess(g.guesses.at(-1).word, wordleFeedback(g.guesses.at(-1).word, g.word))}. ${wordleKnown(g.guesses, g.word)}` : "");
    return `Unscramble: ${g.scrambled.toUpperCase().split("").join(" ")} (${g.word.length} letters).`;
  }
  start({ chan, kind, by }) {
    const k = { hang: "hangman", hangman: "hangman", wordle: "wordle", word: "wordle", unscramble: "unscramble", anagram: "unscramble", scramble: "unscramble" }[low(kind)] ?? null;
    if (!k) return { ok: false, message: "Games: hangman, wordle or unscramble." };
    const cur = this.game(chan);
    if (cur) return { ok: false, message: `A ${cur.kind} game is already going. ${this.#status(cur)} Say ${this.cmd ?? "`"}stop to end it.` };
    let g;
    if (k === "wordle") g = { kind: k, word: FIVE[this.rand(0, FIVE.length)], guesses: [] };
    else {
      const word = WORDS[this.rand(0, WORDS.length)];
      g = k === "hangman" ? { kind: k, word, found: [], wrong: [], lives: 6 } : { kind: k, word, scrambled: scramble(word, this.rand), hints: 0 };
    }
    Object.assign(g, { chan, by, startedAt: this.now(), lastAt: this.now() });
    this.state.games[low(chan)] = g;
    this.#save();
    return { ok: true, message: `New ${k} game! ${this.#status(g)}${k === "wordle" ? ` ${WORDLE_TERMS}${this.boardHint ? ` ${this.boardHint}` : ""}` : ""}` };
  }
  // Is this line a plausible guess for the game running in this channel?
  looksLikeGuess(chan, text) {
    const g = this.game(chan);
    if (!g) return false;
    const t = low(text).trim().replace(/[.!?]+$/, "");
    if (!/^[a-z]+$/.test(t)) return false;
    if (g.kind === "hangman") return t.length === 1 || t.length === g.word.length;
    if (g.kind === "wordle") return t.length === 5;
    return t.length === g.word.length;
  }
  #win(nick, chan, g, extra = "") {
    const k = low(nick);
    const w = (this.state.wins[k] ??= { nick, wins: 0 });
    w.nick = nick;
    w.wins++;
    this.#finish(chan, g, `solved by ${nick}`);
    this.#save();
    return { ok: true, won: true, message: `${nick} got it: ${g.word.toUpperCase()}!${extra} Game over. That's ${w.wins} word game win${w.wins === 1 ? "" : "s"} for ${nick}.` };
  }
  guess({ chan, nick, guess }) {
    const g = this.game(chan);
    if (!g) return { ok: false, message: "No word game is running. Start one: hangman, wordle or unscramble." };
    const t = low(guess).trim().replace(/[.!?]+$/, "");
    if (!/^[a-z]+$/.test(t)) return { ok: false, message: "Letters only, please." };
    g.lastAt = this.now();
    if (g.kind === "hangman") {
      if (t.length === g.word.length) {
        if (t === g.word) return this.#win(nick, chan, g);
        g.wrongWords ??= [];
        if (g.wrongWords.includes(t)) { this.#save(); return { ok: false, message: `${t.toUpperCase()} was already guessed. ${this.#status(g)}` }; }
        g.wrongWords.push(t);
        g.lives -= 1;
      } else if (t.length === 1) {
        if (g.found.includes(t) || g.wrong.includes(t)) { this.#save(); return { ok: false, message: `${t.toUpperCase()} was already guessed. ${this.#status(g)}` }; }
        if (g.word.includes(t)) {
          g.found.push(t);
          if (g.word.split("").every((c) => g.found.includes(c))) return this.#win(nick, chan, g);
          this.#save();
          const n = g.word.split("").filter((c) => c === t).length;
          return { ok: true, message: `Yes, ${n} ${t.toUpperCase()}${n > 1 ? "s" : ""}. ${this.#status(g)}` };
        }
        g.wrong.push(t);
        g.lives -= 1;
      } else return { ok: false, message: `Guess one letter or the whole ${g.word.length}-letter word.` };
      if (g.lives <= 0) { delete this.state.games[low(chan)]; this.#save(); return { ok: true, lost: true, message: `Out of misses! The word was ${g.word.toUpperCase()}.` }; }
      this.#save();
      return { ok: true, message: `Nope. ${this.#status(g)}` };
    }
    if (g.kind === "wordle") {
      if (t.length !== 5) return { ok: false, message: "Wordle guesses are 5 letters." };
      if (t === g.word) {
        const n = g.guesses.length + 1;
        return this.#win(nick, chan, g, ` Solved in ${n} guess${n === 1 ? "" : "es"}: ${wordleRecap([...g.guesses, { word: t }], g.word)}.`);
      }
      // not a word (when there's a word list to check against): doesn't cost a guess
      if (this.isWord && !FIVE.includes(t) && !this.isWord(t)) { this.#save(); return { ok: false, notWord: true, message: `${t.toUpperCase()} isn't in my word list, so it doesn't count. Try another.` }; }
      const fb = wordleFeedback(t, g.word);
      if (g.guesses.some((x) => x.word === t)) { this.#save(); return { ok: false, message: `${t.toUpperCase()} was already guessed. ${this.#status(g)}` }; }
      const line = describeGuess(t, fb);
      g.guesses.push({ nick, word: t, line });
      if (g.guesses.length >= 6) { this.#finish(chan, g, "out of guesses"); this.#save(); return { ok: true, lost: true, message: `${line}. Out of guesses, game over! It was ${g.word.toUpperCase()}. The game: ${wordleRecap(g.guesses, g.word)}.` }; }
      this.#save();
      return { ok: true, message: `${line}. ${wordleKnown(g.guesses, g.word)} ${left(6 - g.guesses.length)}.` };
    }
    if (t === g.word) return this.#win(nick, chan, g);
    this.#save();
    return { ok: true, message: `Not ${t.toUpperCase()}. ${this.#status(g)}` };
  }
  hint(chan) {
    const g = this.game(chan);
    if (!g) return { ok: false, message: "No word game is running." };
    if (g.kind === "unscramble") {
      g.hints = Math.min((g.hints ?? 0) + 1, g.word.length - 1);
      this.#save();
      return { ok: true, message: `Hint: it starts with ${g.word.slice(0, g.hints).toUpperCase().split("").join(" ")}. ${this.#status(g)}` };
    }
    if (g.kind === "hangman") {
      const c = g.word.split("").find((x) => !g.found.includes(x));
      return { ok: true, message: `Hint: try a letter from ${["aeiou".includes(c) ? "the vowels" : "the consonants"]}. ${this.#status(g)}` };
    }
    const right = new Set(g.guesses.flatMap((x) => x.word.split("").filter((c, i) => c === g.word[i])));
    const c = g.word.split("").find((x) => !right.has(x)) ?? g.word[0];
    return { ok: true, message: `Hint: the word contains ${c.toUpperCase()}.` };
  }
  status(chan) {
    const g = this.game(chan);
    return g ? { ok: true, message: this.#status(g) } : { ok: false, message: "No word game is running." };
  }
  // End a game, keeping a finished Wordle for a while so people can still ask for its board.
  #finish(chan, g, how) {
    if (g.kind === "wordle") (this.state.last ??= {})[low(chan)] = { word: g.word, guesses: g.guesses, how, at: this.now() };
    delete this.state.games[low(chan)];
  }
  // The classic colored-square board, for sighted players. Only on request: screen readers read
  // every square out, so the spoken results never include it.
  // { colors: true } gives IRC color tiles (for the helper to send); otherwise emoji squares.
  board(chan, { colors = false } = {}) {
    const live = this.game(chan);
    const g = live?.kind === "wordle" ? live : this.state.last?.[low(chan)];
    if (!g || (!live && this.now() - g.at > 30 * 60_000)) return { ok: false, message: "No Wordle board to show right now." };
    if (!g.guesses.length && live) return { ok: true, message: "Wordle board: no guesses yet." };
    const SQ = { "right spot": "\u{1F7E9}", "wrong spot": "\u{1F7E8}", no: "⬛" };
    const rows = [...g.guesses.map((x) => x.word), ...(g.how?.startsWith("solved") ? [g.word] : [])]
      .map((w, i) => (colors ? `${i + 1} ${ircTiles(w, g.word)}` : `${i + 1} ${wordleFeedback(w, g.word).map((s) => SQ[s]).join("")} ${w.toUpperCase()}`));
    const head = live ? `Wordle board (${g.guesses.length} of 6)` : `Last Wordle board (${g.word.toUpperCase()}, ${g.how})`;
    return { ok: true, message: `${head}: ${rows.join(", ")}` };
  }
  giveUp(chan) {
    const g = this.game(chan);
    if (!g) return { ok: false, message: "No word game is running." };
    this.#finish(chan, g, "given up");
    this.#save();
    return { ok: true, message: `Game over. The word was ${g.word.toUpperCase()}.` };
  }
  // forget someone: their guesses in a running or just-finished Wordle lose the name
  scrub(nick) {
    const k = low(nick);
    let any = false;
    for (const g of [...Object.values(this.state.games ?? {}), ...Object.values(this.state.last ?? {})]) {
      for (const x of g.guesses ?? []) if (low(x?.nick) === k) { x.nick = "someone"; any = true; }
      if (g.by && low(g.by) === k) { g.by = "someone"; any = true; }
      if (g.how?.startsWith("solved by ") && low(g.how.slice(10)) === k) { g.how = "solved by someone"; any = true; }
    }
    if (any) this.#save();
    return any;
  }
  scores() {
    const top = Object.values(this.state.wins).sort((a, b) => b.wins - a.wins).slice(0, 10);
    return { ok: true, message: top.length ? `Word game wins: ${top.map((w) => `${w.nick} ${w.wins}`).join(", ")}.` : "Nobody has won a word game yet." };
  }
}
