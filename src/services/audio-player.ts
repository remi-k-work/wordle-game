// services, features, and other libraries
import { Context, Effect, Fiber, Layer, Option, Ref, Schema } from "effect";
import { AtomRegistry } from "effect/reactivity";
import { sharedAtomRegistry } from "@/ui/atom-registry-provider";

// types
import type { Atom } from "effect/reactivity";

// A rejected `audio.play()` is modeled as a typed error (not bare `unknown` in
// the error channel) so the failure stays diagnosable through Effect's logging
class AudioPlaybackError extends Schema.TaggedError<AudioPlaybackError, { readonly brand: unique symbol }>()("AudioPlaybackError", {
  cause: Schema.Defect(),
}) {}

// Starts playback only after registering completion listeners, so a short clip
// cannot finish between `play()` resolving and the service beginning to listen
const playThroughCompletion = (audio: HTMLAudioElement) =>
  Effect.callback<void, AudioPlaybackError>((resume) => {
    let completed = false;

    const cleanup = () => {
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
    };
    function finish(result: Effect.Effect<void, AudioPlaybackError>) {
      if (completed) return;
      completed = true;
      cleanup();
      resume(result);
    }
    function onEnded() {
      finish(Effect.void);
    }
    function onError() {
      finish(Effect.fail(new AudioPlaybackError({ cause: audio.error ?? new Error("Audio playback failed.") })));
    }

    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);

    try {
      void audio.play().catch((cause) => finish(Effect.fail(new AudioPlaybackError({ cause }))));
    } catch (cause) {
      finish(Effect.fail(new AudioPlaybackError({ cause })));
    }

    return Effect.sync(cleanup);
  });

// Browser-side playback of a generated MP3 buffer; the service instance owns the
// shared audio element, the active Blob URL, and its volume subscription
export class AudioPlayer extends Context.Service<AudioPlayer>()("AudioPlayer", {
  make: Effect.gen(function* () {
    const registry = yield* AtomRegistry.AtomRegistry;
    const scope = yield* Effect.scope;
    const audioRef = yield* Ref.make<Option.Option<HTMLAudioElement>>(Option.none());
    const currentPlaybackRef = yield* Ref.make<Option.Option<Fiber.Fiber<void>>>(Option.none());

    // Lazy-init the shared element once per service instance
    const getAudio = Ref.modify(audioRef, (existing) => {
      if (Option.isSome(existing)) return [existing.value, existing] as const;
      const audio = new Audio();
      audio.preload = "auto";
      return [audio, Option.some(audio)] as const;
    });

    const play = Effect.fn("AudioPlayer.play")(function* (audioBuffer: Uint8Array<ArrayBufferLike>, volumeAtom: Atom.Atom<number>) {
      if (typeof window === "undefined" || typeof Audio === "undefined") {
        yield* Effect.logWarning("HTMLAudio is not supported in this environment.");
        return;
      }

      // Guard empty TTS input
      if (audioBuffer.byteLength === 0) return;

      // Cancel any current playback; its finalizer pauses the element and
      // releases the previous Blob URL and volume subscription
      const previous = yield* Ref.getAndSet(currentPlaybackRef, Option.none());
      if (Option.isSome(previous)) yield* Fiber.interrupt(previous.value);

      const audio = yield* getAudio;

      // Copy defensively: keeps the atom's buffer replayable (a fresh copy is
      // also ArrayBuffer-backed, which is a valid BlobPart without a cast)
      const playback = Effect.acquireUseRelease(
        Effect.sync(() => URL.createObjectURL(new Blob([new Uint8Array(audioBuffer)], { type: "audio/mpeg" }))),
        (url) =>
          Effect.acquireUseRelease(
            Effect.sync(() =>
              registry.subscribe(
                volumeAtom,
                (voiceVolume) => {
                  audio.volume = voiceVolume;
                },
                { immediate: true }
              )
            ),
            () =>
              Effect.gen(function* () {
                audio.src = url;

                yield* playThroughCompletion(audio).pipe(Effect.catchTag("AudioPlaybackError", (error) => Effect.logWarning("Audio playback failed.", error)));
              }),
            (unsubscribe) =>
              Effect.sync(() => {
                audio.pause();
                unsubscribe();
                audio.removeAttribute("src");
                audio.load();
              })
          ),
        (url) => Effect.sync(() => URL.revokeObjectURL(url))
      ).pipe(Effect.catchDefect((defect) => Effect.logError("Audio playback failed.", defect)));

      // startImmediately keeps `audio.play()` in the click's user-activation window
      const fiber = yield* Effect.forkIn(playback, scope, { startImmediately: true });
      yield* Ref.set(currentPlaybackRef, Option.some(fiber));
    });

    return { play } as const;
  }),
}) {
  // Production: `make` with the app's shared atom registry wired in
  static readonly layer = Layer.effect(this, this.make).pipe(Layer.provide(Layer.succeed(AtomRegistry.AtomRegistry, sharedAtomRegistry)));

  // Same `make` with the atom registry left open, so a test that forgets one fails to compile
  static readonly layerWithoutDependencies = Layer.effect(this, this.make);
}
