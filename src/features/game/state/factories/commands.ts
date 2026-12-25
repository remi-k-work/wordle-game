// services, features, and other libraries
import { Effect, Layer } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { GameCommands } from "@/features/game/machines/protocol";
import { ModalPeer } from "@/machines/modal/service";
import { GameDataPeer } from "@/features/game/machines/game-data/service";
import { WordChallengePeer } from "@/features/game/machines/word-challenge/service";
import { RunSessionPeer } from "@/features/game/machines/run-session/service";
import { WordMetaPeer } from "@/features/game/machines/word-meta/service";
import { OverdriveHacksPeer } from "@/features/overdrive-hacks/machines/overdrive-hacks/service";

// The single place the cross-machine protocol lives, built from the instance's peer services
export const makeGameCommands = Layer.effect(
  GameCommands,
  Effect.gen(function* () {
    // Resolved once at build time and provided to every command below, so the service's
    // surface is the fan-out itself and callers never thread the registry through
    const registry = yield* AtomRegistry.AtomRegistry;
    const modal = yield* ModalPeer;
    const gameData = yield* GameDataPeer;
    const wordChallenge = yield* WordChallengePeer;
    const runSession = yield* RunSessionPeer;
    const wordMeta = yield* WordMetaPeer;
    const overdriveHacks = yield* OverdriveHacksPeer;

    const provideRegistry = <A, E>(command: Effect.Effect<A, E, AtomRegistry.AtomRegistry>) =>
      Effect.provideService(command, AtomRegistry.AtomRegistry, registry);

    return GameCommands.of({
      // A word is requested both when a run starts and between words: close any open modal and ask game-data to pick the next word
      requestNextWord: provideRegistry(
        Effect.all([Atom.set(modal.send, { type: "closed" }), Atom.set(gameData.send, { type: "nextWordRequested" })], {
          discard: true,
        })
      ),

      // A word ended (won or lost): stop the overdrive hacks and show the status modal
      endPuzzle: provideRegistry(
        Effect.all([Atom.set(overdriveHacks.send, { type: "puzzleEnded" }), Atom.set(modal.send, { type: "opened", modalType: "status" })], {
          discard: true,
        })
      ),

      // The active run is forfeited: abandon the word challenge, stop the overdrive hacks, and show the status modal
      forfeitRun: provideRegistry(
        Effect.all(
          [
            Atom.set(wordChallenge.send, { type: "runForfeited" }),
            Atom.set(overdriveHacks.send, { type: "puzzleEnded" }),
            Atom.set(modal.send, { type: "opened", modalType: "status" }),
          ],
          { discard: true }
        )
      ),

      // A language change abandons every in-flight feature machine and reloads the game data for the new language
      applySolutionsLanguage: ({ solutionsLanguage }) =>
        provideRegistry(
          Effect.all(
            [
              Atom.set(runSession.send, { type: "solutionsLanguageChanged" }),
              Atom.set(wordChallenge.send, { type: "solutionsLanguageChanged" }),
              Atom.set(overdriveHacks.send, { type: "solutionsLanguageChanged" }),
              Atom.set(wordMeta.send, { type: "resetRequested" }),
              Atom.set(gameData.send, { type: "solutionsLanguageChanged", solutionsLanguage }),
            ],
            { discard: true }
          )
        ),

      // A new secret word was picked: start the puzzle in the word challenge, the overdrive hacks, and the word metadata
      publishSecretWord: ({ theSecretWord }) =>
        provideRegistry(
          Effect.all(
            [
              Atom.set(wordMeta.send, { type: "secretWordPicked", theSecretWord }),
              Atom.set(wordChallenge.send, { type: "secretWordPicked", theSecretWord }),
              Atom.set(overdriveHacks.send, { type: "puzzleStarted" }),
            ],
            { discard: true }
          )
        ),

      // The dictionary finished loading for the current language (no word yet — idle)
      publishGameData: ({ dictionary }) => provideRegistry(Atom.set(wordChallenge.send, { type: "gameDataLoaded", dictionary })),
    });
  })
);
