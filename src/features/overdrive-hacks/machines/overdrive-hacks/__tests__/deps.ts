// services, features, and other libraries
import { Option } from "effect";
import { Atom } from "effect/reactivity";
import { makeEventSink } from "@/lib/__tests__/machine-harness";

// types
import type { EventFromLogic } from "xstate";
import type { GameData } from "@/features/game/machines/game-data/models";
import type { WordChallenge } from "@/features/game/machines/word-challenge/models";
import type { WordMeta } from "@/features/game/machines/word-meta/models";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { OverdriveHacksDeps } from "@/features/overdrive-hacks/machines/overdrive-hacks";
import type { makeWordChallengeMachine } from "@/features/game/machines/word-challenge";
import type { makeRunSessionMachine } from "@/features/game/machines/run-session";
import type { modalMachine } from "@/machines/modal";

// Per-test dependencies for OverdriveHacks tests, seeded with valid Word
// Challenge defaults and fresh recording sinks for all three peer seams.
export const makeOverdriveHacksDeps = () => {
  const wordChallengeSink = makeEventSink<EventFromLogic<ReturnType<typeof makeWordChallengeMachine>>>();
  const runSessionSink = makeEventSink<EventFromLogic<ReturnType<typeof makeRunSessionMachine>>>();
  const modalSink = makeEventSink<EventFromLogic<typeof modalMachine>>();

  const deps: OverdriveHacksDeps = {
    wordChallengeSend: wordChallengeSink.atom,
    runSessionSend: runSessionSink.atom,
    modalSend: modalSink.atom,
    theSecretWord: Atom.make<WordChallenge["theSecretWord"]>(Option.some("APPLE")),
    wordleGuesses: Atom.make<WordChallenge["wordleGuesses"]>(["AUDIO"]),
    keypad: Atom.make<GameData["keypad"]>(Option.some(["A", "E", "P", "L", "X", "Y", "Z"])),
    theRiddle: Atom.make<WordMeta["theRiddle"]>(Option.none()),
    wordDefinition: Atom.make<WordMeta["wordDefinition"]>(Option.none()),
    settingsSolutionsLanguage: Atom.make<SolutionsLanguage>("En"),
  };

  return {
    deps,
    wordChallengeEvents: wordChallengeSink.events,
    runSessionEvents: runSessionSink.events,
    modalEvents: modalSink.events,
  };
};
