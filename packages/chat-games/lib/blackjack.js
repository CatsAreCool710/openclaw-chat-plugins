// Blackjack: `bj deals a hand against the dealer (the bot), for credits from the same wallet as the
// slots (lib/slots.js: everyone starts with 100, a daily top-up when broke). One hand per player at a
// time; several people can play at once, each against their own dealer hand, all from one six-deck
// shoe. `hit, `stand, `double (on a hard 9, 10 or 11). Blackjack pays 3 to 2 (rounded down), the
// dealer hits a soft 17 and checks for blackjack under an ace or a ten, five cards without busting
// win (a five-card Charlie), no splitting or insurance. Perfect basic strategy gets back about 99.9%
// of what it bets (simulated, millions of hands), plain "hit below 17" about 95%: the Charlie is
// worth over 1% to the player, which the soft-17 and doubling rules take back. A hand left alone for two minutes stands; tick()
// returns those. Cards are said as words, ranks only (suits don't matter here and are noise for a
// screen reader): "nine and king, 19". Hands are saved, so a restart doesn't eat a bet.
import { randomInt } from "node:crypto";
import { parseBet, MIN_BET, MAX_BET, DEFAULT_BET } from "./slots.js";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs.join(""));

export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const NAMES = { A: "ace", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine", 10: "ten", J: "jack", Q: "queen", K: "king" };
export const DECKS = 6;
export const RESHUFFLE_AT = 78; // a quarter of the shoe left: shuffle before the next deal
export const IDLE_MS = 120_000;
// house rules, in one place (tests and the payback check change them)
export const RULES = { charlie: 5, hitSoft17: true, doubleOn: "9-11" }; // doubleOn: "any" or "9-11" (hard 9, 10, 11)

export const cardName = (c) => NAMES[c];
const aName = (c) => `${/^[ae]/.test(NAMES[c]) ? "an" : "a"} ${NAMES[c]}`;
const isTen = (c) => ["10", "J", "Q", "K"].includes(c);

// { total, soft }: aces count 11 when that doesn't go over 21 (soft), otherwise 1
export function total(cards) {
  let t = 0, aces = 0;
  for (const c of cards) {
    if (c === "A") { aces++; t += 1; } else t += isTen(c) ? 10 : Number(c);
  }
  const soft = aces > 0 && t + 10 <= 21;
  return { total: soft ? t + 10 : t, soft };
}
export const isBlackjack = (cards) => cards.length === 2 && total(cards).total === 21;
// "nine, two and four, 15", "ace and six, soft 17"
export function describe(cards) {
  const t = total(cards);
  return `${list(cards.map(cardName))}, ${t.soft && t.total < 21 ? "soft " : ""}${t.total}`;
}
// The dealer's rule: draw below 17 and on a soft 17 (RULES.hitSoft17), stand on the rest. Adds to cards; returns it.
export function dealerPlays(cards, draw) {
  for (let t = total(cards); t.total < 17 || (RULES.hitSoft17 && t.total === 17 && t.soft); t = total(cards)) cards.push(draw());
  return cards;
}

export class Blackjack {
  // wallet: the Slots instance (its fund(), player(), state and save()); rand(n): 0 to n-1
  constructor({ wallet, rand = (n) => randomInt(0, n), now = () => Date.now(), idleMs = IDLE_MS, cmd = "`" }) {
    Object.assign(this, { wallet, rand, now, idleMs, cmd });
    this.state.bjHands ??= {};
    this.state.shoe ??= [];
  }
  get state() { return this.wallet.state; } // one file with the credits, so a hand and its bet save together
  get hands() { return this.state.bjHands; }
  hand(nick) { return this.hands[low(nick)]; }
  save() { this.wallet.save(); }
  shuffle() {
    const shoe = [];
    for (let d = 0; d < DECKS; d++) for (const r of RANKS) for (let s = 0; s < 4; s++) shoe.push(r);
    for (let i = shoe.length - 1; i > 0; i--) { const j = this.rand(i + 1); [shoe[i], shoe[j]] = [shoe[j], shoe[i]]; }
    this.state.shoe = shoe;
  }
  #draw() {
    if (!this.state.shoe.length) this.shuffle();
    return this.state.shoe.pop();
  }
  #stats(p) {
    return (p.bj ??= { hands: 0, wins: 0, losses: 0, pushes: 0, blackjacks: 0, doubles: 0, doubleWins: 0, charlies: 0, busts: 0, biggest: 0, won: 0 });
  }
  #canDouble(h) {
    const t = total(h.player);
    if (RULES.doubleOn === "9-11" && (t.soft || t.total < 9 || t.total > 11)) return false;
    return h.player.length === 2 && (this.wallet.player(h.nick)?.credits ?? 0) >= h.bet;
  }
  #ask(h) {
    return this.#canDouble(h) ? `${this.cmd}hit, ${this.cmd}stand or ${this.cmd}double?` : `${this.cmd}hit or ${this.cmd}stand?`;
  }
  #where(h) {
    return `${h.nick} has ${describe(h.player)}, and the dealer shows ${aName(h.dealer[0])}.`;
  }
  #none(nick) {
    return { ok: false, quiet: true, message: `${nick}, you don't have a blackjack hand. ${this.cmd}bj deals one (${this.cmd}bj 10 bets 10).` };
  }

  // `bj, `bj 10, `bj max
  deal({ nick, chan, bet: raw = "" }) {
    const k = low(nick);
    const open = this.hands[k];
    if (open) return { ok: false, quiet: true, message: `${nick}, you already have a hand going: ${this.#where(open)} ${this.#ask(open)}` };
    const want = parseBet(raw);
    if (want == null) return { ok: false, quiet: true, message: `Bet ${MIN_BET} to ${MAX_BET} credits, like ${this.cmd}bj 10 (just ${this.cmd}bj bets ${DEFAULT_BET}).` };
    const f = this.wallet.fund(nick);
    if (f.broke) return { ok: false, quiet: true, message: f.message };
    const p = f.p;
    const first = !p.bj;
    this.#stats(p);
    if (this.state.shoe.length < RESHUFFLE_AT) this.shuffle();
    const bet = Math.min(want, p.credits);
    p.credits -= bet;
    const h = { nick, chan, bet, player: [], dealer: [], at: this.now(), doubled: false };
    h.player.push(this.#draw()); h.dealer.push(this.#draw()); h.player.push(this.#draw()); h.dealer.push(this.#draw());
    this.hands[k] = h;
    const lead = `${f.note}${nick} bets ${bet}. ${this.#where(h)}`;
    const rules = first ? ` First hand: get closer to 21 than me without going over; aces are 1 or 11, faces 10. Blackjack pays 3 to 2, double on 9 to 11, I hit soft 17, five cards without busting wins. Same credits as slots.` : "";
    // naturals: a player's blackjack is settled at once; the dealer checks under an ace or a ten
    if (isBlackjack(h.player)) return this.#settle(h, isBlackjack(h.dealer) ? "bothBlackjack" : "blackjack", lead, rules);
    if ((h.dealer[0] === "A" || isTen(h.dealer[0])) && isBlackjack(h.dealer)) return this.#settle(h, "dealerBlackjack", lead, rules);
    this.save();
    return { ok: true, done: false, message: `${lead} ${this.#ask(h)}${rules}` };
  }
  hit({ nick }) {
    const h = this.hand(nick);
    if (!h) return this.#none(nick);
    const c = this.#draw();
    h.player.push(c);
    h.at = this.now();
    const t = total(h.player).total;
    const lead = `${h.nick} draws ${aName(c)}: ${describe(h.player)}.`;
    if (t > 21) return this.#settle(h, "bust", `${lead} Bust!`);
    if (RULES.charlie && h.player.length >= RULES.charlie) return this.#settle(h, "charlie", `${lead} Five cards without busting, a five-card Charlie!`);
    if (t === 21) return this.#settle(h, "stand", lead);
    this.save();
    return { ok: true, done: false, message: `${lead} ${this.#ask(h)}` };
  }
  stand({ nick }) {
    const h = this.hand(nick);
    if (!h) return this.#none(nick);
    return this.#settle(h, "stand", `${h.nick} stands on ${total(h.player).total}.`);
  }
  double({ nick }) {
    const h = this.hand(nick);
    if (!h) return this.#none(nick);
    if (h.player.length !== 2) return { ok: false, quiet: true, message: `${h.nick}, you can only double on your first two cards. ${this.#ask(h)}` };
    const ht = total(h.player);
    if (RULES.doubleOn === "9-11" && (ht.soft || ht.total < 9 || ht.total > 11)) return { ok: false, quiet: true, message: `${h.nick}, you can only double on a hard 9, 10 or 11. ${this.#ask(h)}` };
    const p = this.wallet.player(h.nick);
    if (p.credits < h.bet) return { ok: false, quiet: true, message: `${h.nick}, doubling takes another ${h.bet} credits and you have ${p.credits}. ${this.#ask(h)}` };
    p.credits -= h.bet;
    h.bet *= 2;
    h.doubled = true;
    const c = this.#draw();
    h.player.push(c);
    const lead = `${h.nick} doubles to ${h.bet} and draws ${aName(c)}: ${describe(h.player)}.`;
    return this.#settle(h, total(h.player).total > 21 ? "bust" : "stand", total(h.player).total > 21 ? `${lead} Bust!` : lead);
  }
  // `bj peek: a dirty trick, once a hand. Half the time they get a look at the dealer's face-down
  // card; the other half the dealer catches them and the hand is forfeit.
  peek({ nick }) {
    const h = this.hand(nick);
    if (!h) return this.#none(nick);
    if (h.peeked) return { ok: false, quiet: true, message: `${h.nick}, the dealer is watching you very closely now. ${this.#ask(h)}` };
    h.peeked = true;
    const s = this.#stats(this.wallet.player(h.nick));
    s.peeks = (s.peeks ?? 0) + 1;
    if (this.rand(2) === 0) {
      this.save();
      return { ok: true, done: false, message: `${h.nick} drops a card on the floor and, bending down to get it, sneaks a look: the dealer's face-down card is ${aName(h.dealer[1])}. ${this.#ask(h)}` };
    }
    s.caughtPeeking = (s.caughtPeeking ?? 0) + 1;
    return this.#settle(h, "caught", `${h.nick} leans over for a sneaky look at the dealer's face-down card, and the dealer slaps a hand down on it.`);
  }
  // how: stand (the dealer plays it out), bust, charlie, blackjack, bothBlackjack, dealerBlackjack, caught (peeking)
  #settle(h, how, lead, rules = "") {
    const p = this.wallet.player(h.nick);
    const pt = total(h.player).total;
    let outcome, dealer = "";
    if (how === "stand") {
      const shown = h.dealer.slice(0, 2);
      dealerPlays(h.dealer, () => this.#draw());
      const drawn = h.dealer.slice(2);
      const dt = total(h.dealer).total;
      dealer = ` The dealer has ${list(shown.map(cardName))}${drawn.length ? `, then draws ${list(drawn.map(cardName))}` : ""}: ${dt > 21 ? `${dt}, bust` : dt}.`;
      outcome = dt > 21 || pt > dt ? "win" : pt < dt ? "lose" : "push";
    } else if (how === "bust") outcome = "lose";
    else if (how === "charlie") outcome = "win";
    else if (how === "blackjack") { outcome = "blackjack"; dealer = ` Blackjack! The dealer had ${list(h.dealer.map(cardName))}.`; }
    else if (how === "bothBlackjack") { outcome = "push"; dealer = ` Blackjack, but the dealer has one too: ${list(h.dealer.map(cardName))}.`; }
    else if (how === "caught") { outcome = "lose"; dealer = ` Caught cheating: the hand is forfeit.`; }
    else { outcome = "lose"; dealer = ` The dealer turns over ${aName(h.dealer[1])}: blackjack.`; }
    const back = outcome === "win" ? h.bet * 2 : outcome === "blackjack" ? h.bet + Math.floor((h.bet * 3) / 2) : outcome === "push" ? h.bet : 0;
    const net = back - h.bet;
    p.credits += back;
    const s = this.#stats(p);
    s.hands++;
    if (net > 0) { s.wins++; s.won += net; s.biggest = Math.max(s.biggest, net); } else if (net < 0) s.losses++; else s.pushes++;
    if (outcome === "blackjack") s.blackjacks++;
    if (how === "charlie") s.charlies++;
    if (how === "bust") s.busts++;
    if (h.doubled) { s.doubles++; if (net > 0) s.doubleWins++; }
    p.peak = Math.max(p.peak ?? 0, p.credits);
    delete this.hands[low(h.nick)];
    this.save();
    const has = plural(p.credits, "credit");
    const result = outcome === "blackjack" ? `${h.nick} wins ${net} (3 to 2) and has ${has}.`
      : net > 0 ? `${h.nick} wins ${net} and has ${has}.`
      : net === 0 ? `A push: ${h.nick} gets the ${h.bet} back and has ${has}.`
      : `${h.nick} loses ${h.bet} and has ${has} left.`;
    return { ok: true, done: true, outcome, how, net, bet: h.bet, chan: h.chan, nick: h.nick,
      hint: "Don't repeat the cards or the numbers in your own sentence.",
      message: `${lead}${dealer} ${result}${rules}` };
  }
  // hands left alone too long stand on what they have: [{ chan, nick, message, ... }]
  tick() {
    const now = this.now(), out = [];
    for (const h of Object.values(this.hands)) {
      if (now - h.at <= this.idleMs) continue;
      out.push(this.#settle(h, "stand", `${h.nick} went quiet, so ${h.nick} stands on ${total(h.player).total}.`));
    }
    return out;
  }
  // `bj hand: where a hand stands
  show(nick) {
    const h = this.hand(nick);
    return h ? { ok: true, quiet: true, message: `${this.#where(h)} ${this.#ask(h)}` } : this.#none(nick);
  }
  board() {
    const ps = Object.values(this.state.players).filter((p) => p.bj?.hands).sort((a, b) => b.bj.wins - a.bj.wins || b.bj.hands - a.bj.hands).slice(0, 5);
    if (!ps.length) return { ok: true, message: `Nobody has played blackjack yet. ${this.cmd}bj deals a hand.` };
    return { ok: true, message: `Blackjack, most hands won: ${ps.map((p, i) => `${i + 1}. ${p.nick} ${p.bj.wins} of ${p.bj.hands}`).join(", ")}.` };
  }
  // a forgotten player's open hand goes too (the slots side forgets the credits and stats)
  forget(nick) {
    if (!this.hands[low(nick)]) return "";
    delete this.hands[low(nick)];
    this.save();
    return "blackjack hand";
  }
}
