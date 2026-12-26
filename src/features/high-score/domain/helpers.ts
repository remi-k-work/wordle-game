// services, features, and other libraries
import { Array, Option } from "effect";
import { calculatePotentialScoreFromElapsed } from "@/features/game/domain/game-logic";
import { getBasePointsPerTurn, getSpeedMultiplier } from "@/features/game/domain/helpers";

// constants
import { PLAYER_NAME_LENGTH } from "./constants";

// Masks typed input to the uppercase ASCII letters the PlayerName schema accepts
export const sanitizePlayerInitials = (typed: string) =>
  typed
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, PLAYER_NAME_LENGTH);

// Compare a candidate run against the tail (last/10th) entry of the top-10 list
const beatsTop10Tail = <T extends { score: number; streak: number }>(top10: ReadonlyArray<T>, score: number, streak: number) =>
  Option.exists(Array.last(top10), (tail) => score > tail.score || (score === tail.score && streak > tail.streak));

// A run qualifies for the Top 10 while the board is not full
export const qualifiesForTop10 = <T extends { score: number; streak: number }>(top10: ReadonlyArray<T>, score: number, streak: number) =>
  top10.length < 10 || beatsTop10Tail(top10, score, streak);

// The score readings shared by both scoring-simulator modes
export const getScoreReadings = (guessedTurn: number, timeElapsed: number) => ({
  potentialScore: calculatePotentialScoreFromElapsed(guessedTurn, timeElapsed),
  basePointsPerTurn: getBasePointsPerTurn(guessedTurn),
  speedMultiplier: getSpeedMultiplier(timeElapsed),
});

// The three numbers every part of the simulator shows
export type ScoreReadings = ReturnType<typeof getScoreReadings>;
