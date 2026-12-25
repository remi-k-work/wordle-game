import { assert, describe, it } from "@effect/vitest";
import { voicesForLanguage } from "../helpers";

const voice = (name: string, lang: string): SpeechSynthesisVoice => ({
  default: false,
  lang,
  localService: true,
  name,
  voiceURI: name,
});

describe("voicesForLanguage", () => {
  const voices = [voice("English US", "en-US"), voice("English UK", "en-GB"), voice("Polish", "pl-PL")];

  it("keeps only voices whose locale prefix matches the active solutions language", () => {
    assert.deepEqual(voicesForLanguage(voices, "En"), [voices[0], voices[1]]);
    assert.deepEqual(voicesForLanguage(voices, "Pl"), [voices[2]]);
  });

  it("returns an empty list when no voice matches the language", () => {
    assert.deepEqual(voicesForLanguage([voices[2]], "En"), []);
  });
});
