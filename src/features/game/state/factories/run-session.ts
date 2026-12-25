// services, features, and other libraries
import { Equal, Option } from "effect";
import { Atom } from "effect/reactivity";
import { createActorAtoms } from "@xstate/effect/atom";
import { RunSession } from "@/features/game/machines/run-session/models";
import { runSessionMachine } from "@/features/game/machines/run-session";
import { createMachineState } from "@/lib/machine-atoms";

// types
import type { KeyValueStore } from "effect/persistence";
import type { RequirementsFrom } from "@xstate/effect";
import type { Events as RunSessionEvents, RunResult } from "@/features/game/machines/run-session/models";
import type { WordChallenge } from "@/features/game/machines/word-challenge/models";

// constants
import { INITIAL_RUN_SESSION } from "@/features/game/machines/run-session/constants";

// Run-session owns a persisted KVS atom; the machine mirrors every snapshot back into it and hydrates its input from the first read
export const makeRunSessionState = (runtime: Atom.AtomRuntime<RequirementsFrom<typeof runSessionMachine> | KeyValueStore.KeyValueStore, never>) => {
  // Persistent storage for tracking the current arcade run progress and high water marks
  const runSessionAtom = Atom.kvs({
    runtime,
    key: "@wordle/runSession",
    schema: RunSession,
    defaultValue: INITIAL_RUN_SESSION,
  }).pipe(Atom.keepAlive);

  // A completed run belongs to the result UI, not durable active-run storage
  const runResultAtom = Atom.make<Option.Option<RunResult>>(Option.none()).pipe(Atom.keepAlive);

  const runSessionMachineBag = Atom.make((get) => createActorAtoms(runtime, runSessionMachine, { input: get.once(runSessionAtom) })).pipe(Atom.keepAlive);
  const { snapshot: runSessionMachineAtom, send: runSessionMachineSendAtom } = createMachineState(runSessionMachine, runSessionMachineBag, {
    onSnapshot: (get, snapshot) => {
      if (!Equal.equals(get.once(runSessionAtom), snapshot.context)) get.set(runSessionAtom, snapshot.context);
    },
  });

  // Specialized selectors for granular state access and optimized re-renders
  const runSessionRunIdAtom = runSessionMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.runId));
  const runSessionCreatedAtAtom = runSessionMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.createdAt));
  const runSessionRunScoreAtom = runSessionMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.runScore));
  const runSessionStreakAtom = runSessionMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.streak));
  const runSessionBestRunScoreAtom = runSessionMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.bestRunScore));
  const runSessionBestStreakAtom = runSessionMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.bestStreak));

  return {
    runSessionMachineAtom,
    runSessionMachineSendAtom,
    runSessionRunIdAtom,
    runSessionCreatedAtAtom,
    runSessionRunScoreAtom,
    runSessionStreakAtom,
    runSessionBestRunScoreAtom,
    runSessionBestStreakAtom,
    runResultAtom,
  };
};

// Confirming a forfeit is a synchronous hop between the run session and the word challenge, so it is a write atom
export const makeConfirmForfeitRunAtom = (deps: {
  readonly runSessionSend: Atom.Writable<unknown, RunSessionEvents>;
  readonly wordChallengeSnapshot: Atom.Atom<{ readonly context: WordChallenge }>;
}) =>
  Atom.writable<null, void>(
    () => null,
    (ctx) => {
      const wordChallenge = ctx.get(deps.wordChallengeSnapshot).context;
      ctx.set(deps.runSessionSend, { type: "runForfeited", wordChallenge });
    }
  );
