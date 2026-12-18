// services, features, and other libraries
import { Effect } from "effect";

// types
import type { GameCommandsShape } from "@/features/game/machines/protocol";

export interface CommandsStub {
  readonly commands: GameCommandsShape;
  readonly calls: string[];
}

export const makeCommandsStub = (): CommandsStub => {
  const calls: string[] = [];
  const commands: GameCommandsShape = {
    requestNextWord: Effect.sync(() => {
      calls.push("requestNextWord");
    }),
    endPuzzle: Effect.sync(() => {
      calls.push("endPuzzle");
    }),
    forfeitRun: Effect.sync(() => {
      calls.push("forfeitRun");
    }),
    applySolutionsLanguage: ({ solutionsLanguage }) =>
      Effect.sync(() => {
        calls.push(`applySolutionsLanguage:${solutionsLanguage}`);
      }),
    publishSecretWord: ({ theSecretWord }) =>
      Effect.sync(() => {
        calls.push(`publishSecretWord:${theSecretWord}`);
      }),
    publishGameData: () =>
      Effect.sync(() => {
        calls.push("publishGameData");
      }),
  };

  return { commands, calls };
};
