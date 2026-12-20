import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";
import { pickStrongerColor } from "../helpers";

describe("helpers", () => {
  describe("pickStrongerColor", () => {
    it("prefers green over yellow", () => {
      assert.strictEqual(pickStrongerColor(Option.some("yellow"), "green"), "green");
      assert.strictEqual(pickStrongerColor(Option.some("green"), "yellow"), "green");
    });

    it("prefers yellow over grey", () => {
      assert.strictEqual(pickStrongerColor(Option.some("grey"), "yellow"), "yellow");
      assert.strictEqual(pickStrongerColor(Option.some("yellow"), "grey"), "yellow");
    });

    it("prefers red over everything", () => {
      assert.strictEqual(pickStrongerColor(Option.some("green"), "red"), "red");
    });

    it("handles initial absence (Option.none)", () => {
      assert.strictEqual(pickStrongerColor(Option.none(), "grey"), "grey");
      assert.strictEqual(pickStrongerColor(Option.none(), "green"), "green");
    });
  });
});
