// Restoring game text the model reworded.
import { restoreGameText } from "../packages/chat-games/lib/restore.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };

console.log("restore game text");
const game = "SLEEP: S absent, L correct, E absent, E absent (only one E), P absent. Letters so far: correct L; present none; absent E, P, S. Pattern: blank L blank blank blank. 5 guesses left.";
// what Juniper actually sent at 13:19
const reworded = 'Alex, your "sleep" guess in the Wordle game came back with the L in the right spot: _ L _ _ _. The other letters aren\'t in the word, and you\'ve got 5 guesses left. Nice bedtime energy, though.';
ok(restoreGameText(reworded, [game]) === `${game} Nice bedtime energy, though.`, "reworded result: exact game text back, her pure commentary kept");
ok(restoreGameText(`Bold move. ${game} Beep beep, nerd.`, [game]) === undefined, "passed on intact: left alone");
ok(restoreGameText(`Bold move.   ${game.replace(/ /g, "  ")}`, [game]) === undefined, "spacing differences don't count as rewording");
const fixed = restoreGameText("Your E is still the only right letter. Very mature of you, Alex. You've got 4 left.", [game]);
ok(fixed === `${game} Very mature of you, Alex.`, "sentences with letters, counts or the guess are dropped");
const trivia = 'Correct, Sam! The answer was C) Insomniac Games. Sam now has 2 points.';
ok(restoreGameText("Nice one! C was right, Insomniac made it. Sam has two points now.", [trivia]).startsWith(trivia), "works for trivia too");
const two = ["New wordle game! Wordle: guess the 5-letter word, 6 guesses left.", game];
ok(restoreGameText(`Here we go! ${two[0]} Anyway, sleep guess got an L.`, two) === `${game} Here we go! ${two[0]}`, "only the missing text is added; text she passed on stays where it was");

const stopped = "Game over. The word was VOCAL.";
ok(restoreGameText("Quitter! The word was RIVER, you were nowhere close. Better luck next time, Jerry.", [stopped]) === `${stopped} Quitter! Better luck next time, Jerry.`, "a made-up answer is dropped, the host's teasing kept");
ok(restoreGameText("Game on, nerds. LOL good luck.", ["New wordle game!"]) === "New wordle game! Game on, nerds.", "capital-letter words are treated as game words");
ok(restoreGameText("I love this one. A classic! Your E is gone.", [game]) === `${game} I love this one. A classic!`, "the words I and A don't count as game letters");
console.log(fails ? `${fails} FAILED` : "all restore tests passed");
process.exit(fails ? 1 : 0);
