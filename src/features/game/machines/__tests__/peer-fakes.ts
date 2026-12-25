import { Effect, Layer, Option } from "effect";
import { Atom } from "effect/reactivity";
import { makeEventSink } from "@/lib/__tests__/machine-harness";
import { ModalPeer } from "@/machines/modal/service";
import { HighScorePeer } from "@/features/high-score/machines/high-score/service";
import { GameSettingsPeer } from "@/features/settings/machines/game-settings/service";
import { RunSessionPeer } from "@/features/game/machines/run-session/service";
import { WordChallengePeer } from "@/features/game/machines/word-challenge/service";
import { GameDataPeer } from "@/features/game/machines/game-data/service";
import { WordMetaPeer } from "@/features/game/machines/word-meta/service";
import { GameCommands } from "@/features/game/machines/protocol";
import { GameTelemetry } from "@/features/telemetry/state/telemetry-attributes";
import { Toast } from "@/services/toast";
import type { Events as ModalEvents } from "@/machines/modal/models";
import type { Events as HighScoreEvents } from "@/features/high-score/machines/high-score/models";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { Events as RunSessionEvents, RunResult, RunSession } from "@/features/game/machines/run-session/models";
import type { Events as WordChallengeEvents, WordChallenge } from "@/features/game/machines/word-challenge/models";
import type { Events as GameDataEvents, GameData } from "@/features/game/machines/game-data/models";
import type { Events as WordMetaEvents, WordMeta } from "@/features/game/machines/word-meta/models";
import type { ToastMessage } from "@/services/toast";
import { INITIAL_RUN_SESSION } from "@/features/game/machines/run-session/constants";

export const makeModalPeerFake = () => {
  const sink = makeEventSink<ModalEvents>();
  return {
    layer: Layer.succeed(ModalPeer, { send: sink.atom }),
    events: sink.events,
    send: sink.atom,
  };
};

export const makeHighScorePeerFake = () => {
  const sink = makeEventSink<HighScoreEvents>();
  return {
    layer: Layer.succeed(HighScorePeer, { send: sink.atom }),
    events: sink.events,
    send: sink.atom,
  };
};

export const makeGameSettingsPeerFake = (options?: { readonly solutionsLanguage?: SolutionsLanguage; readonly atom?: Atom.Atom<SolutionsLanguage> }) => {
  const solutionsLanguage = options?.atom ?? Atom.make<SolutionsLanguage>(options?.solutionsLanguage ?? "En");
  return {
    layer: Layer.succeed(GameSettingsPeer, { solutionsLanguage }),
    solutionsLanguage,
  };
};

export const makeRunSessionPeerFake = (options?: { readonly context?: RunSession; readonly runResult?: Option.Option<RunResult> }) => {
  const sink = makeEventSink<RunSessionEvents>();
  const context = Atom.make<RunSession>(options?.context ?? INITIAL_RUN_SESSION());
  const runResult = Atom.make<Option.Option<RunResult>>(options?.runResult ?? Option.none());
  return {
    layer: Layer.succeed(RunSessionPeer, { send: sink.atom, context, runResult }),
    events: sink.events,
    send: sink.atom,
    context,
    runResult,
  };
};

export const makeWordChallengePeerFake = (options?: {
  readonly theSecretWord?: WordChallenge["theSecretWord"];
  readonly wordleGuesses?: WordChallenge["wordleGuesses"];
}) => {
  const sink = makeEventSink<WordChallengeEvents>();
  const theSecretWord = Atom.make<WordChallenge["theSecretWord"]>(options?.theSecretWord ?? Option.some("APPLE"));
  const wordleGuesses = Atom.make<WordChallenge["wordleGuesses"]>(options?.wordleGuesses ?? ["AUDIO"]);
  return {
    layer: Layer.succeed(WordChallengePeer, { send: sink.atom, theSecretWord, wordleGuesses }),
    events: sink.events,
    send: sink.atom,
    theSecretWord,
    wordleGuesses,
  };
};

export const makeGameDataPeerFake = (options?: { readonly keypad?: GameData["keypad"] }) => {
  const sink = makeEventSink<GameDataEvents>();
  const keypad = Atom.make<GameData["keypad"]>(options?.keypad ?? Option.some(["A", "E", "P", "L", "X", "Y", "Z"]));
  return {
    layer: Layer.succeed(GameDataPeer, { send: sink.atom, keypad }),
    events: sink.events,
    send: sink.atom,
    keypad,
  };
};

export const makeWordMetaPeerFake = (options?: { readonly theRiddle?: WordMeta["theRiddle"]; readonly wordDefinition?: WordMeta["wordDefinition"] }) => {
  const sink = makeEventSink<WordMetaEvents>();
  const theRiddle = Atom.make<WordMeta["theRiddle"]>(options?.theRiddle ?? Option.none());
  const wordDefinition = Atom.make<WordMeta["wordDefinition"]>(options?.wordDefinition ?? Option.none());
  return {
    layer: Layer.succeed(WordMetaPeer, { send: sink.atom, theRiddle, wordDefinition }),
    events: sink.events,
    send: sink.atom,
    theRiddle,
    wordDefinition,
  };
};

export const makeGameCommandsFake = () => {
  const calls: string[] = [];
  const layer = Layer.succeed(GameCommands, {
    requestNextWord: Effect.sync(() => void calls.push("requestNextWord")),
    endPuzzle: Effect.sync(() => void calls.push("endPuzzle")),
    forfeitRun: Effect.sync(() => void calls.push("forfeitRun")),
    applySolutionsLanguage: ({ solutionsLanguage }) => Effect.sync(() => void calls.push(`applySolutionsLanguage:${solutionsLanguage}`)),
    publishSecretWord: ({ theSecretWord }) => Effect.sync(() => void calls.push(`publishSecretWord:${theSecretWord}`)),
    publishGameData: ({ dictionary }) => Effect.sync(() => void calls.push(`publishGameData:${Option.isSome(dictionary) ? "some" : "none"}`)),
  });
  return { layer, calls };
};

export const makeGameTelemetryFake = () => ({
  layer: Layer.succeed(GameTelemetry, {
    trackStartedNewRun: Effect.void,
    trackForfeitedRun: () => Effect.void,
    trackValidGuessSubmitted: () => Effect.void,
    trackInvalidGuessSubmitted: Effect.void,
    trackWordWon: () => Effect.void,
    trackWordLost: () => Effect.void,
  }),
});

export const makeToastFake = () => {
  const toasts: ToastMessage[] = [];
  return {
    layer: Layer.succeed(Toast, { showToast: (toast) => void toasts.push(toast) }),
    toasts,
  };
};
