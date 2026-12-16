// services, features, and other libraries
import { Equal, Option } from "effect";
import { Atom } from "effect/reactivity";
import { createActorAtoms } from "@xstate/effect/atom";
import { RunSession } from "@/features/game/machines/run-session/models";
import { makeRunSessionMachine } from "@/features/game/machines/run-session";
import { createMachineState } from "@/lib/machine-atoms";

// types
import type { EventFromLogic } from "xstate";
import type { RunSessionDeps } from "@/features/game/machines/run-session";
import type { RunResult } from "@/features/game/machines/run-session/models";
import type { WordChallenge } from "@/features/game/machines/word-challenge/models";
import type { RuntimeAtom } from "@/lib/runtime-client";

// constants
import { INITIAL_RUN_SESSION } from "@/features/game/machines/run-session/constants";

// The result atom is the instance's own writable, so only the run session
// machine is injected; everything else belongs to the peer cluster
type RunSessionStateDeps = Omit<RunSessionDeps, "runResult">;

// Run-session owns a persisted KVS atom; the machine mirrors every snapshot back
// into it and hydrates its input from the first read
export const makeRunSessionState = (runtime: typeof RuntimeAtom, deps: RunSessionStateDeps) => {
  // Persistent storage for tracking the current arcade run progress and high water marks
  const runSessionAtom = Atom.kvs({
    runtime,
    key: "@wordle/runSession",
    schema: RunSession,
    defaultValue: INITIAL_RUN_SESSION,
  }).pipe(Atom.keepAlive);

  // A completed run belongs to the result UI, not durable active-run storage
  const runResultAtom = Atom.make<Option.Option<RunResult>>(Option.none()).pipe(Atom.keepAlive);

  const machine = makeRunSessionMachine({ ...deps, runResult: runResultAtom });
  const runSessionMachineBag = Atom.make((get) => createActorAtoms(runtime, machine, { input: get.once(runSessionAtom) })).pipe(Atom.keepAlive);
  const { snapshot: runSessionMachineAtom, send: runSessionMachineSendAtom } = createMachineState(machine, runSessionMachineBag, {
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

// Confirming a forfeit is a synchronous hop between the run session and the word
// challenge, so it is a write atom. The challenge snapshot is injected because
// the two machines are peers.
export const makeConfirmForfeitRunAtom = (deps: {
  readonly runSessionSend: Atom.Writable<unknown, EventFromLogic<ReturnType<typeof makeRunSessionMachine>>>;
  readonly wordChallengeSnapshot: Atom.Atom<{ readonly context: WordChallenge }>;
}) =>
  Atom.writable<null, void>(
    () => null,
    (ctx) => {
      const wordChallenge = ctx.get(deps.wordChallengeSnapshot).context;
      ctx.set(deps.runSessionSend, { type: "runForfeited", wordChallenge });
    }
  );
