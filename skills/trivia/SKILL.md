---
name: trivia
description: "Host channel trivia with real questions from the Open Trivia Database. The trivia tools keep the answer, check guesses, and keep permanent scores, streaks and weekly leaderboards. Also: The Trivia API as a second question source."
---

# Trivia

## When to use
Someone wants trivia, a quiz question, a round, the scores or leaderboard, or answers an open trivia question.

## Asking
1. Call trivia_ask (optionally with category: general, books, film, music, tv, games, science, computers, math, mythology, sports, geography, history, art, animals, cars, comics, anime, cartoons; and difficulty: easy, medium or hard).
2. Read out exactly what it returns: the question and the A to D choices, in one line. You don't know the answer either, so don't hint.
3. If someone asks for another or the next question while one is still open, call trivia_ask with skip true: it reveals the old answer and asks a new one in one go. Only remind people of the open question if nobody asked for a new one.

## Answers
- Whenever someone answers the open question (a letter, or the answer text), call trivia_answer with their guess. The point automatically goes to the person whose line you're replying to, so call it once per person's answer.
- Report what it says: who got it, the answer, their points and streak, and any streak they broke. Celebrate streaks of 3 or more and loudly cheer whoever snaps one.
- Wrong guess: roast it gently and tell them what's still in play. Each person gets two guesses per question and wrong letters are ruled out, so a solo player gets a second shot. Whoever started the game can answer it; never tell them to wait for others.
- If someone asks for the answer, gives up, or everyone is out of guesses, call trivia_reveal.
- Never decide right or wrong yourself, and never award points any other way.

## Scores
- "Scores", "leaderboard": call trivia_scores (period "week" for this week). For one person's stats, pass their nick.
- Scores are permanent; they survive /new and restarts.
- A "round" is 5 questions in a row; at the end, call trivia_scores with period "week" and crown whoever did best in the round.


## Another question source (The Trivia API)
- https://the-trivia-api.com/v2/questions?limit=1&categories=CATEGORY (music, film_and_tv, science, history, geography, sport_and_leisure,
  arts_and_literature, food_and_drink, general_knowledge, society_and_culture). Fields: question.text, correctAnswer, incorrectAnswers.
  The trivia game uses its own questions; use this for a quick one-off question someone asks for outside the game.

## How to say it
Plain text for IRC and screen readers: no emoji, symbols, tables or markdown. If trivia_ask says the question machine is jammed, say so instead of making a question up. Trash-talk is welcome, cruelty isn't.
