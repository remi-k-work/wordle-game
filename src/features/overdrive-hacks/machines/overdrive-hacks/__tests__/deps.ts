// services, features, and other libraries
import { Option } from "effect";
import { Atom } from "effect/reactivity";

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

// The hack tests override every actor and action, so the injected peers are
// never read; they only satisfy the machine factory's required dependency shape.
export const overdriveHacksMachineDeps: OverdriveHacksDeps = {
  wordChallengeSend: Atom.writable<unknown, EventFromLogic<ReturnType<typeof makeWordChallengeMachine>>>(
    () => undefined,
    () => {}
  ),
  runSessionSend: Atom.writable<unknown, EventFromLogic<ReturnType<typeof makeRunSessionMachine>>>(
    () => undefined,
    () => {}
  ),
  modalSend: Atom.writable<unknown, EventFromLogic<typeof modalMachine>>(
    () => undefined,
    () => {}
  ),
  theSecretWord: Atom.make<WordChallenge["theSecretWord"]>(Option.none()),
  wordleGuesses: Atom.make<WordChallenge["wordleGuesses"]>([]),
  keypad: Atom.make<GameData["keypad"]>(Option.none()),
  theRiddle: Atom.make<WordMeta["theRiddle"]>(Option.none()),
  wordDefinition: Atom.make<WordMeta["wordDefinition"]>(Option.none()),
  settingsSolutionsLanguage: Atom.make<SolutionsLanguage>("En"),
};
