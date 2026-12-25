import { afterEach, assert, describe, it, vi } from "@effect/vitest";
import { Effect, Logger } from "effect";
import { SpeechSynthesizer } from "@/services/speech-synthesizer";
import type { SpeechSettings } from "@/services/speech-synthesizer";

class FakeUtterance {
  static instances: Array<FakeUtterance> = [];

  voice: SpeechSynthesisVoice | null = null;
  lang = "";
  volume = 1;
  rate = 1;
  pitch = 1;

  constructor(readonly text: string) {
    FakeUtterance.instances.push(this);
  }
}

class FakeSynth {
  voices: Array<SpeechSynthesisVoice> = [];
  spoken: Array<FakeUtterance> = [];
  cancelCalls = 0;

  getVoices() {
    return this.voices;
  }

  cancel() {
    this.cancelCalls += 1;
  }

  speak(utterance: SpeechSynthesisUtterance) {
    this.spoken.push(utterance as FakeUtterance);
  }
}

const voice = (name: string, lang: string, isDefault = false): SpeechSynthesisVoice => ({
  default: isDefault,
  lang,
  localService: true,
  name,
  voiceURI: name,
});

const englishVoice = voice("English US", "en-US", true);
const polishVoice = voice("Polish", "pl-PL");

const settings: SpeechSettings = {
  solutionsLanguage: "En",
  voiceName: null,
  volume: 1,
  rate: 1,
  pitch: 1,
};

const setup = (voices: Array<SpeechSynthesisVoice> = []) => {
  FakeUtterance.instances = [];
  const synth = new FakeSynth();
  synth.voices = voices;
  vi.stubGlobal("window", { speechSynthesis: synth });
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  return synth;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SpeechSynthesizer", () => {
  it.effect("cancels prior speech and speaks the trimmed text with the selected voice and settings", () =>
    Effect.gen(function* () {
      const synth = setup([englishVoice, polishVoice]);
      const { speak } = yield* SpeechSynthesizer;

      yield* speak("  Hello world  ", { ...settings, voiceName: "English US", volume: 0.5, rate: 1.25, pitch: 0.75 });

      assert.strictEqual(synth.cancelCalls, 1);
      assert.lengthOf(synth.spoken, 1);
      const [utterance] = synth.spoken;
      assert.strictEqual(utterance.text, "Hello world");
      assert.strictEqual(utterance.voice, englishVoice);
      assert.strictEqual(utterance.lang, "en-US");
      assert.strictEqual(utterance.volume, 0.5);
      assert.strictEqual(utterance.rate, 1.25);
      assert.strictEqual(utterance.pitch, 0.75);
    }).pipe(Effect.provide(SpeechSynthesizer.layer))
  );

  it.effect("prefers the stored voice name over the active language", () =>
    Effect.gen(function* () {
      const synth = setup([englishVoice, polishVoice]);
      const { speak } = yield* SpeechSynthesizer;

      yield* speak("Hello", { ...settings, voiceName: "Polish" });

      assert.strictEqual(synth.spoken[0].voice, polishVoice);
      assert.strictEqual(synth.spoken[0].lang, "pl-PL");
    }).pipe(Effect.provide(SpeechSynthesizer.layer))
  );

  it.effect("falls back to the default voice in the active language, then the first voice in it", () =>
    Effect.gen(function* () {
      const englishUk = voice("English UK", "en-GB");
      const synth = setup([polishVoice, englishUk, englishVoice]);
      const { speak } = yield* SpeechSynthesizer;

      yield* speak("Hello", settings);
      assert.strictEqual(synth.spoken[0].voice, englishVoice);

      synth.spoken = [];
      synth.voices = [polishVoice, englishUk, voice("English AU", "en-AU")];
      yield* speak("Hello", settings);
      assert.strictEqual(synth.spoken[0].voice, englishUk);

      synth.spoken = [];
      yield* speak("Hello", { ...settings, solutionsLanguage: "Pl" });
      assert.strictEqual(synth.spoken[0].voice, polishVoice);
    }).pipe(Effect.provide(SpeechSynthesizer.layer))
  );

  it.effect("uses any available voice as a last resort, or the language locale when there are none", () =>
    Effect.gen(function* () {
      const synth = setup([polishVoice]);
      const { speak } = yield* SpeechSynthesizer;

      yield* speak("Hello", settings);
      assert.strictEqual(synth.spoken[0].voice, polishVoice);
      assert.strictEqual(synth.spoken[0].lang, "pl-PL");

      synth.spoken = [];
      synth.voices = [];
      yield* speak("Hello", settings);
      assert.isNull(synth.spoken[0].voice);
      assert.strictEqual(synth.spoken[0].lang, "en-US");

      synth.spoken = [];
      yield* speak("Cześć", { ...settings, solutionsLanguage: "Pl" });
      assert.strictEqual(synth.spoken[0].lang, "pl-PL");
    }).pipe(Effect.provide(SpeechSynthesizer.layer))
  );

  it.effect("ignores empty or whitespace-only text", () =>
    Effect.gen(function* () {
      const synth = setup([englishVoice]);
      const { speak } = yield* SpeechSynthesizer;

      yield* speak("", settings);
      yield* speak("   ", settings);

      assert.strictEqual(synth.cancelCalls, 0);
      assert.lengthOf(synth.spoken, 0);
      assert.lengthOf(FakeUtterance.instances, 0);
    }).pipe(Effect.provide(SpeechSynthesizer.layer))
  );

  it.effect("logs a warning and does nothing when speech synthesis is unsupported", () => {
    FakeUtterance.instances = [];
    vi.stubGlobal("window", undefined);

    return Effect.gen(function* () {
      let logCount = 0;
      const Recorder = Logger.make<unknown, void>(() => {
        logCount += 1;
      });

      const { speak } = yield* SpeechSynthesizer;
      yield* speak("Hello", settings).pipe(Effect.provide(Logger.layer([Recorder])));

      assert.strictEqual(logCount, 1);
      assert.lengthOf(FakeUtterance.instances, 0);
    }).pipe(Effect.provide(SpeechSynthesizer.layer));
  });
});
