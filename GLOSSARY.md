# Wordle Game

An arcade word-guessing game where players chain consecutive word puzzles into scored runs, spend run points on power-up hacks, and compete on a persisted high-score leaderboard.

## Language

**Game Instance**:
A single, isolated game environment owning one active **Run**, **Word Challenge**, **Overdrive Hack** state, **Game Settings**, and **High Score** flow.
_Avoid_: App state, game store, runtime

**Peer Service**:
The Effect service through which the machines of a **Game Instance** reach each other, carrying one peer machine's events and the data its peers may read.
_Avoid_: Machine runtime, constructor deps, dependency bag

**Run**:
A sequence of **Word Challenges** played consecutively until the player forfeits or fails a word, accumulating a score and streak.
_Avoid_: Match, round, game session

**Word Challenge**:
A single puzzle within a **Run** where the player attempts to guess a secret word within a fixed number of turns.
_Avoid_: Puzzle, level, board

**Overdrive Hack**:
A power-up purchased with points from the current **Run**'s score to eliminate unused letters, reveal clues, or override the **Word Challenge**.
_Avoid_: Boost, perk, cheat

**Game Settings**:
Player preferences for a **Game Instance**, including the solutions language and speech synthesis voice options.
_Avoid_: Preferences, config

**High Score**:
A persisted leaderboard entry recording a completed **Run**'s score and streak.
_Avoid_: Leaderboard record, trophy
