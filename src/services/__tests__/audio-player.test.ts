import { afterEach, assert, describe, it, vi } from "@effect/vitest";
import { Effect, Layer, Logger } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { AudioPlayer } from "@/services/audio-player";

class FakeAudio {
  static instances: Array<FakeAudio> = [];
  static rejectPlay = false;
  static endDuringPlay = false;

  preload = "";
  src = "";
  volume = 1;
  paused = false;
  playCalls = 0;
  loadCalls = 0;
  removedAttributes: Array<string> = [];
  private readonly listeners = new Map<string, Set<EventListener>>();

  constructor() {
    FakeAudio.instances.push(this);
  }

  play() {
    this.playCalls += 1;
    this.paused = false;
    if (FakeAudio.endDuringPlay) this.emit("ended");
    return FakeAudio.rejectPlay ? Promise.reject(new Error("playback blocked")) : Promise.resolve();
  }

  pause() {
    this.paused = true;
  }

  removeAttribute(name: string) {
    this.removedAttributes.push(name);
    if (name === "src") this.src = "";
  }

  load() {
    this.loadCalls += 1;
  }

  addEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
    if (typeof listener !== "function") return;
    const listeners = this.listeners.get(type) ?? new Set<EventListener>();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
    if (typeof listener !== "function") return;
    this.listeners.get(type)?.delete(listener);
  }

  listenerCount(type: string) {
    return this.listeners.get(type)?.size ?? 0;
  }

  emit(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener(new Event(type));
  }
}

const setup = () => {
  FakeAudio.instances = [];
  FakeAudio.rejectPlay = false;
  FakeAudio.endDuringPlay = false;
  vi.stubGlobal("window", {});
  vi.stubGlobal("Audio", FakeAudio);

  let urlCount = 0;
  const createObjectURL = vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:test-${++urlCount}`);
  const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

  const registry = AtomRegistry.make({
    scheduleTask: (task) => {
      task();
      return () => {};
    },
  });
  const layer = AudioPlayer.layerWithoutDependencies.pipe(Layer.provide(Layer.succeed(AtomRegistry.AtomRegistry, registry)));

  return { registry, layer, createObjectURL, revokeObjectURL };
};

// Let the playback fiber run past its promise suspension and finalizers
const settle = Effect.gen(function* () {
  for (let i = 0; i < 20; i++) yield* Effect.yieldNow;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AudioPlayer", () => {
  it.effect("plays the buffer, follows volume changes, and releases resources when playback ends", () => {
    const { registry, layer, createObjectURL, revokeObjectURL } = setup();

    return Effect.gen(function* () {
      const player = yield* AudioPlayer;
      const volume = Atom.make(0.5);

      yield* player.play(Uint8Array.from([1, 2, 3]), volume);
      assert.lengthOf(FakeAudio.instances, 1);
      const audio = FakeAudio.instances[0];

      assert.strictEqual(audio.preload, "auto");
      assert.strictEqual(audio.playCalls, 1);
      assert.strictEqual(audio.src, "blob:test-1");
      assert.strictEqual(audio.volume, 0.5);
      assert.lengthOf(createObjectURL.mock.calls, 1);

      registry.set(volume, 0.25);
      assert.strictEqual(audio.volume, 0.25);

      yield* settle;
      assert.strictEqual(audio.listenerCount("ended"), 1);
      assert.strictEqual(audio.listenerCount("error"), 1);

      audio.emit("ended");
      yield* settle;

      assert.strictEqual(audio.src, "");
      assert.isTrue(audio.paused);
      assert.strictEqual(audio.loadCalls, 1);
      assert.strictEqual(audio.listenerCount("ended"), 0);
      assert.strictEqual(audio.listenerCount("error"), 0);
      assert.isTrue(revokeObjectURL.mock.calls.some(([url]) => url === "blob:test-1"));
    }).pipe(Effect.provide(layer));
  });

  it.effect("replaces the active playback and reuses the shared element", () => {
    const { layer, revokeObjectURL } = setup();

    return Effect.gen(function* () {
      const player = yield* AudioPlayer;
      const volume = Atom.make(1);

      yield* player.play(Uint8Array.from([1]), volume);
      yield* settle;
      const audio = FakeAudio.instances[0];
      assert.strictEqual(audio.listenerCount("ended"), 1);

      yield* player.play(Uint8Array.from([2]), volume);

      assert.lengthOf(FakeAudio.instances, 1);
      assert.strictEqual(audio.playCalls, 2);
      assert.strictEqual(audio.src, "blob:test-2");
      assert.isTrue(audio.loadCalls >= 1);
      assert.isTrue(revokeObjectURL.mock.calls.some(([url]) => url === "blob:test-1"));

      yield* settle;
      assert.strictEqual(audio.listenerCount("ended"), 1);
    }).pipe(Effect.provide(layer));
  });

  it.effect("releases resources when the browser rejects playback", () => {
    const { layer, revokeObjectURL } = setup();
    FakeAudio.rejectPlay = true;

    return Effect.gen(function* () {
      const player = yield* AudioPlayer;

      yield* player.play(Uint8Array.from([1]), Atom.make(1));
      yield* settle;

      const audio = FakeAudio.instances[0];
      assert.strictEqual(audio.src, "");
      assert.strictEqual(audio.loadCalls, 1);
      assert.strictEqual(audio.listenerCount("ended"), 0);
      assert.isTrue(revokeObjectURL.mock.calls.some(([url]) => url === "blob:test-1"));
    }).pipe(Effect.provide(layer));
  });

  it.effect("does not miss a completion event that fires as playback starts", () => {
    const { layer, revokeObjectURL } = setup();
    FakeAudio.endDuringPlay = true;

    return Effect.gen(function* () {
      const player = yield* AudioPlayer;

      yield* player.play(Uint8Array.from([1]), Atom.make(1));
      yield* settle;

      const audio = FakeAudio.instances[0];
      assert.strictEqual(audio.playCalls, 1);
      assert.strictEqual(audio.src, "");
      assert.strictEqual(audio.loadCalls, 1);
      assert.strictEqual(audio.listenerCount("ended"), 0);
      assert.strictEqual(audio.listenerCount("error"), 0);
      assert.deepStrictEqual(revokeObjectURL.mock.calls, [["blob:test-1"]]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("logs media errors and releases playback resources", () => {
    const { layer, revokeObjectURL } = setup();
    let logCount = 0;
    const recorder = Logger.make<unknown, void>(() => {
      logCount += 1;
    });

    return Effect.gen(function* () {
      const player = yield* AudioPlayer;

      yield* player.play(Uint8Array.from([1]), Atom.make(1));
      yield* settle;

      const audio = FakeAudio.instances[0];
      audio.emit("error");
      yield* settle;

      assert.strictEqual(logCount, 1);
      assert.strictEqual(audio.src, "");
      assert.strictEqual(audio.loadCalls, 1);
      assert.isTrue(revokeObjectURL.mock.calls.some(([url]) => url === "blob:test-1"));
    }).pipe(Effect.provide(Layer.mergeAll(layer, Logger.layer([recorder]))));
  });

  it.effect("releases the Blob URL when volume subscription setup fails", () => {
    const { registry, layer, revokeObjectURL } = setup();
    const subscribe = vi.spyOn(registry, "subscribe").mockImplementation(() => {
      throw new Error("subscription failed");
    });

    return Effect.gen(function* () {
      const player = yield* AudioPlayer;
      yield* player.play(Uint8Array.from([1]), Atom.make(1));
      yield* settle;

      assert.lengthOf(subscribe.mock.calls, 1);
      assert.deepStrictEqual(revokeObjectURL.mock.calls, [["blob:test-1"]]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("does nothing for an empty buffer or an unsupported environment", () => {
    const { layer } = setup();

    return Effect.gen(function* () {
      const player = yield* AudioPlayer;

      yield* player.play(new Uint8Array(), Atom.make(1));
      assert.lengthOf(FakeAudio.instances, 0);

      vi.stubGlobal("window", undefined);
      yield* player.play(Uint8Array.from([1]), Atom.make(1));
      assert.lengthOf(FakeAudio.instances, 0);
    }).pipe(Effect.provide(layer));
  });
});
