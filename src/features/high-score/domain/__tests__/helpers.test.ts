import { assert, describe, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { PlayerName } from "../models";
import { sanitizePlayerInitials } from "../helpers";

const decodePlayerName = Schema.decodeUnknownOption(PlayerName);

describe("PlayerName", () => {
  it("accepts three uppercase ASCII letters, trimming surrounding whitespace", () => {
    assert.deepStrictEqual(decodePlayerName("ABC"), Option.some("ABC"));
    assert.deepStrictEqual(decodePlayerName("  XYZ  "), Option.some("XYZ"));
  });

  it("rejects lowercase, non-ASCII letters, symbols, and wrong lengths", () => {
    assert.deepStrictEqual(decodePlayerName("abc"), Option.none());
    assert.deepStrictEqual(decodePlayerName("ĄĆĘ"), Option.none());
    assert.deepStrictEqual(decodePlayerName("A1C"), Option.none());
    assert.deepStrictEqual(decodePlayerName("A!C"), Option.none());
    assert.deepStrictEqual(decodePlayerName("AB"), Option.none());
    assert.deepStrictEqual(decodePlayerName("ABCD"), Option.none());
  });
});

describe("sanitizePlayerInitials", () => {
  it("uppercases letters, drops disallowed characters, and caps the length", () => {
    assert.strictEqual(sanitizePlayerInitials("abc"), "ABC");
    assert.strictEqual(sanitizePlayerInitials(" a-b!c "), "ABC");
    assert.strictEqual(sanitizePlayerInitials("abcdef"), "ABC");
    assert.strictEqual(sanitizePlayerInitials("123"), "");
  });
});
